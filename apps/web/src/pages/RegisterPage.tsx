import { Link } from "react-router";
import { EmailLinkForm } from "../components/EmailLinkForm";
import { AuthShell } from "../components/ui";

export function RegisterPage() {
  return (
    <AuthShell title="Create your account">
      <EmailLinkForm withName submitLabel="Create account" />
      <p className="mt-4 text-center text-sm text-ink-2">
        Already registered?{" "}
        <Link to="/login" className="font-medium text-accent underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
