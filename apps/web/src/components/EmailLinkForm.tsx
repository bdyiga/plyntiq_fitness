import { registerFormSchema, signInCodeSchema, signInFormSchema } from "@plyntiq/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { authClient } from "../lib/auth-client";
import { Button, Field, FormError } from "./ui";

type FieldErrors = Partial<Record<string, string>>;

/**
 * Asks for an email (and a name when creating an account) and sends a
 * one-time sign-in link and code. The beta is invite-only, but the answer is
 * the same for every email, so it never reveals who is invited or has an account.
 */
export function EmailLinkForm({ withName, submitLabel }: { withName: boolean; submitLabel: string }) {
  const [sentTo, setSentTo] = useState<{ email: string; name?: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = withName
      ? registerFormSchema.safeParse({ name: form.get("name"), email: form.get("email") })
      : signInFormSchema.safeParse({ email: form.get("email") });
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setError(null);
    setSubmitting(true);
    const { email } = parsed.data;
    const name = "name" in parsed.data ? String(parsed.data.name) : undefined;
    const { error } = await authClient.signIn.magicLink({
      email,
      ...(name ? { name } : {}),
      callbackURL: "/dashboard",
      newUserCallbackURL: "/welcome",
    });
    setSubmitting(false);
    if (error) {
      setError(linkError(error));
      return;
    }
    setSentTo({ email, ...(name ? { name } : {}) });
  }

  if (sentTo) {
    return (
      <div className="space-y-4">
        <div role="status" className="space-y-1.5">
          <p className="font-semibold">Check your email</p>
          <p className="text-ink-2">
            Open the link we sent to <span className="font-semibold text-ink">{sentTo.email}</span>, or type the code from the same email.
            Both expire in 15 minutes.
          </p>
          <p className="text-sm text-ink-2">Nothing after a few minutes? Check spam, and that this is the address you were invited with.</p>
        </div>
        <CodeForm email={sentTo.email} name={sentTo.name} />
        <button type="button" onClick={() => setSentTo(null)} className="text-sm font-medium text-accent underline">
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormError message={error} />
      {withName && <Field label="Name" name="name" autoComplete="name" error={fieldErrors.name} />}
      <Field label="Email" name="email" type="email" autoComplete="email" error={fieldErrors.email} />
      <Button type="submit" disabled={submitting} arrow>
        {submitting ? "Sending link…" : submitLabel}
      </Button>
      <p className="text-sm text-ink-2">
        {withName && "Plyntiq is invite-only during the beta, so use the email you were invited with. "}
        No password needed: we email you a link and a code to sign in.
      </p>
    </form>
  );
}

function linkError({ status, code }: { status: number; code?: string | undefined }) {
  if (code === "ADDRESS_LIMIT") return "That email has asked for too many links today. Use the newest one we sent, or try again tomorrow.";
  if (code === "DAILY_EMAIL_LIMIT") return "Plyntiq can't send any more sign-in emails today. Please try again tomorrow.";
  if (status === 429) return "Too many links requested. Please wait a few minutes and try again.";
  return "We couldn't send the link. Please try again.";
}

/**
 * Signs in with the code from the email, in this same window. It's the way in
 * for the app on an iPhone Home Screen, where an emailed link opens in Safari
 * and signs in there instead.
 */
function CodeForm({ email, name }: { email: string; name?: string | undefined }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | undefined>();
  const [checking, setChecking] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = signInCodeSchema.safeParse(new FormData(e.currentTarget).get("code"));
    if (!code.success) {
      setError(code.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    setChecking(true);
    const { error } = await authClient.signIn.emailOtp({ email, otp: code.data, ...(name ? { name } : {}) });
    setChecking(false);
    if (error) {
      setError(
        error.status === 429
          ? "Too many tries. Please wait a few minutes."
          : error.status === 400 || error.status === 403
            ? "That code didn't work. Check it's from the newest email, or ask for a new one."
            : "We couldn't check the code. Please try again.",
      );
      return;
    }
    // Forget the signed-out answer; the guards then send new athletes to /welcome.
    queryClient.clear();
    navigate("/dashboard", { replace: true });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} error={error} />
      <Button type="submit" disabled={checking}>
        {checking ? "Checking…" : "Sign in with code"}
      </Button>
    </form>
  );
}
