import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { Button, ButtonAnchor, ButtonLink } from "../src/components/ui";

describe("sweep pill button", () => {
  it("is a real button whose name is read once, with the sweep copy hidden", () => {
    render(<Button arrow>Sign in</Button>);
    const button = screen.getByRole("button", { name: "Sign in" });
    expect(button).toHaveClass("sweep");
    // The main action is filled at rest, so it stands out on phones without hover.
    expect(button).toHaveClass("sweep-solid");
    const copy = button.querySelector(".sweep-fill");
    expect(copy).toHaveAttribute("aria-hidden", "true");
    expect(copy).toHaveTextContent("Sign in");
    // The visible arrow is decoration too.
    expect(button.querySelector(":scope > .sweep-arrow")).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps other variants plain, with no hidden copy", () => {
    render(<Button variant="secondary">Cancel</Button>);
    const button = screen.getByRole("button", { name: "Cancel" });
    expect(button).not.toHaveClass("sweep");
    expect(button.querySelector(".sweep-fill")).toBeNull();
  });

  it("works as a link and an in-page anchor", () => {
    render(
      <MemoryRouter>
        <ButtonLink to="/register" size="lg" arrow>Start Tracking</ButtonLink>
        <ButtonAnchor href="#explore" variant="inverse">Try it</ButtonAnchor>
        <ButtonLink to="/register" variant="night">Join</ButtonLink>
      </MemoryRouter>,
    );
    const night = screen.getByRole("link", { name: "Join" });
    expect(night).toHaveClass("sweep", "sweep-night");
    expect(night.querySelector(".sweep-fill")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Start Tracking" })).toHaveAttribute("href", "/register");
    expect(screen.getByRole("link", { name: "Try it" })).toHaveClass("sweep", "sweep-inverse");
  });

  it("stays disabled without the fill when it can't be used", () => {
    render(<Button disabled>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
