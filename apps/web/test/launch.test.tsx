import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import headers from "../public/_headers?raw";
import { ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("live site security settings", () => {
  const csp = headers.match(/Content-Security-Policy: (.*)/)![1]!;
  const directive = (name: string) => csp.split(";").map((d) => d.trim().split(/\s+/)).find(([n]) => n === name)?.slice(1);

  it("let camera timing play the athlete's own video from the phone", () => {
    // The video is opened as a blob: address, which 'self' alone doesn't cover.
    expect(directive("media-src")).toEqual(["'self'", "blob:"]);
  });

  it("still allow scripts and requests only from the app itself", () => {
    expect(directive("default-src")).toEqual(["'self'"]);
    expect(directive("script-src")).toEqual(["'self'"]);
    expect(directive("connect-src")).toEqual(["'self'"]);
  });
});

describe("privacy notice and support", () => {
  it("opens without an account and gives the support address", async () => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", "help@example.com");
    renderRoute("/privacy");
    expect(await screen.findByRole("heading", { level: 1, name: "Privacy notice" })).toBeInTheDocument();
    expect(screen.getByText(/It's run independently/)).toBeInTheDocument();
    expect(screen.getByText(/^Version of \w+ \d+, \d{4}$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "help@example.com" })).toHaveAttribute("href", "mailto:help@example.com");
  });

  it("says so where no support address is set", async () => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", "");
    renderRoute("/support");
    expect(await screen.findByText(/no support email/)).toBeInTheDocument();
  });

  it("is one tap from sign-in and from Settings, and Back returns there", async () => {
    mockApi({ "GET /api/me": ME, "GET /api/me/shares": { shares: [] } });
    const { router } = renderRoute("/settings");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Privacy" }));
    expect(router.state.location.pathname).toBe("/privacy");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));

    await router.navigate("/login");
    expect(await screen.findByRole("link", { name: "Support" })).toHaveAttribute("href", "/support");
  });

  it("goes to the front page when opened directly", async () => {
    const { router } = renderRoute("/support");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});
