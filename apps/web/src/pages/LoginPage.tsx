import { Link, useSearchParams } from "react-router";
import { EmailLinkForm } from "../components/EmailLinkForm";
import { AuthShell, FormError } from "../components/ui";
import { heldWorkouts } from "../lib/device-store";

export function LoginPage() {
  const [params] = useSearchParams();
  const held = heldWorkouts();
  const expired = params.has("link") || params.has("error");
  return (
    <AuthShell title="Sign in">
      {expired && (
        <div className="mb-4">
          <FormError message="That sign-in link has expired or was already used. Ask for a new one below." />
        </div>
      )}
      {held > 0 && (
        <p role="status" className="mb-4 font-semibold">
          {held === 1 ? "1 workout is" : `${held} workouts are`} waiting on this phone. Sign in again to save {held === 1 ? "it" : "them"}.
        </p>
      )}
      <EmailLinkForm withName={false} submitLabel="Email me a sign-in link" />
      <p className="mt-4 text-center text-sm text-ink-2">
        New to Plyntiq?{" "}
        <Link to="/register" className="font-medium text-accent underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
