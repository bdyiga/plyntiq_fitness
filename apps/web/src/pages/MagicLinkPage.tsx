import { useState } from "react";
import { Link } from "react-router";
import { AuthShell, Button } from "../components/ui";
import { takeTokenFromHash, verifyLinkUrl } from "../lib/email-links";

/**
 * Where the emailed sign-in link lands. It asks for one click before using the
 * link, because email security scanners open links by themselves and would
 * otherwise use up the one-time link before the athlete does.
 */
export function MagicLinkPage() {
  const [token] = useState(takeTokenFromHash);
  if (!token) {
    return (
      <AuthShell title="This link is incomplete">
        <p className="text-ink-2">Open the link from your email again, or ask for a new one.</p>
        <Link to="/login" className="mt-4 inline-block font-medium text-accent underline">
          Get a new sign-in link
        </Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Sign in to Plyntiq">
      <p className="mb-4 text-ink-2">You're one tap away.</p>
      <Button type="button" arrow onClick={() => window.location.assign(verifyLinkUrl(token))}>
        Continue
      </Button>
    </AuthShell>
  );
}
