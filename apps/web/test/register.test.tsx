import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

const magicLink = vi.hoisted(() => vi.fn(async () => ({ data: { status: true }, error: null })));
vi.mock("../src/lib/auth-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/lib/auth-client")>();
  // Better Auth's client keeps its own fetch, so the sign-in call is stubbed here.
  return { ...real, authClient: { signIn: { magicLink } } };
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("sign-in by emailed link", () => {
  it("creates an account with just a name and email, and says to check email", async () => {
    magicLink.mockClear();
    renderRoute("/register");
    const user = userEvent.setup();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Name"), "Test Athlete");
    await user.type(screen.getByLabelText("Email"), "athlete@example.com");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Check your email")).toBeInTheDocument();
    expect(screen.getByText("athlete@example.com")).toBeInTheDocument();
    expect(magicLink).toHaveBeenCalledWith(expect.objectContaining({ email: "athlete@example.com", name: "Test Athlete", newUserCallbackURL: "/welcome" }));
  });

  it("checks the email before sending anything", async () => {
    magicLink.mockClear();
    renderRoute("/login");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(magicLink).not.toHaveBeenCalled();
  });

  it("asks for a tap before using the emailed link, and clears it from the address bar", async () => {
    mockApi({});
    window.history.replaceState(null, "", "/auth/link#token=abc123");
    const assign = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, hash: "#token=abc123", pathname: "/auth/link", assign } as Location);
    renderRoute("/auth/link");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/auth\/magic-link\/verify\?token=abc123&/));
    expect(window.history.state).toBeNull();
  });

  it("explains an expired link on the sign-in page", async () => {
    renderRoute("/login?link=expired");
    expect(await screen.findByText(/expired or was already used/)).toBeInTheDocument();
  });
});

describe("age and privacy confirmation", () => {
  it("sends a new athlete to the confirmation screen first and saves both boxes", async () => {
    let consent = true;
    const api = mockApi({
      "GET /api/me": () => ({ ...ME, user: { ...ME.user, consentRequired: consent }, profile: null }),
      "POST /api/me/consent": () => {
        consent = false;
        return { consentRequired: false };
      },
    });
    const { router } = renderRoute("/dashboard");
    await waitFor(() => expect(router.state.location.pathname).toBe("/welcome"));
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByText("You must be 18 or older to use Plyntiq")).toBeInTheDocument();
    expect(api.sent("POST", "/api/me/consent")).toHaveLength(0);

    await user.click(screen.getByLabelText("I am 18 or older"));
    await user.click(screen.getByLabelText(/I have read the privacy notice/));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/onboarding"));
    expect(api.sent("POST", "/api/me/consent")[0]!.body).toMatchObject({ adultConfirmed: true });
  });
});

describe("RequireAuth", () => {
  it("redirects signed-out visitors from the dashboard to login", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "unauthenticated", message: "Sign in" } }), { status: 401 }),
    );
    const { router } = renderRoute("/dashboard");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("sends signed-in athletes without a profile to onboarding", async () => {
    mockApi({ "GET /api/me": { ...ME, profile: null } });
    const { router } = renderRoute("/dashboard");
    await waitFor(() => expect(router.state.location.pathname).toBe("/onboarding"));
  });
});
