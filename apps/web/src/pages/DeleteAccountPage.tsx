import { useState } from "react";
import { Link } from "react-router";
import { AuthShell, Button } from "../components/ui";
import { deleteAccountUrl, takeTokenFromHash } from "../lib/email-links";
import { startDeletion } from "../lib/leaving";
import { useMe } from "../lib/use-me";

/**
 * Where the emailed deletion link lands. Deleting needs this click and the
 * athlete's session in this browser; the link alone deletes nothing.
 */
export function DeleteAccountPage() {
  const [token] = useState(takeTokenFromHash);
  const { data: me, isPending } = useMe();

  if (!token) {
    return (
      <AuthShell title="This link is incomplete">
        <p className="text-ink-2">Open the link from your email again, or ask for a new one in Settings.</p>
      </AuthShell>
    );
  }
  if (isPending) return <p className="p-6 text-ink-2">Loading…</p>;
  if (!me) {
    return (
      <AuthShell title="Sign in first">
        <p className="text-ink-2">
          For your safety, open this link on a device where you're signed in to Plyntiq. The link still works for an hour.
        </p>
        <Link to="/login" className="mt-4 inline-block font-medium text-accent underline">
          Sign in
        </Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Delete your account?">
      <p className="mb-4 text-ink-2">
        This permanently deletes the account for <span className="font-semibold text-ink">{me.user.email}</span>, your profile and all of
        your training records. It can't be undone.
      </p>
      <div className="space-y-3">
        <Button type="button" variant="danger" onClick={() => {
          startDeletion(me.user.id);
          window.location.assign(deleteAccountUrl(token));
        }}>
          Delete my account permanently
        </Button>
        <Link to="/settings" className="block text-center text-sm font-medium text-accent underline">
          Keep my account
        </Link>
      </div>
    </AuthShell>
  );
}
