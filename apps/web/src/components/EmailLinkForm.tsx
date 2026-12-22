import { registerFormSchema, signInFormSchema } from "@plyntiq/shared";
import { useState, type FormEvent } from "react";
import { authClient } from "../lib/auth-client";
import { Button, Field, FormError } from "./ui";

type FieldErrors = Partial<Record<string, string>>;

/**
 * Asks for an email (and a name when creating an account) and sends a
 * one-time sign-in link. The same request signs in a known email and creates
 * an account for a new one, so the answer never reveals which it was.
 */
export function EmailLinkForm({ withName, submitLabel }: { withName: boolean; submitLabel: string }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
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
      setError(error.status === 429 ? "Too many links requested. Please wait a few minutes and try again." : "We couldn't send the link. Please try again.");
      return;
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div role="status" className="space-y-3">
        <p className="font-semibold">Check your email</p>
        <p className="text-ink-2">
          We sent a sign-in link to <span className="font-semibold text-ink">{sentTo}</span>. It works once and expires in 15 minutes.
        </p>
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
      <p className="text-sm text-ink-2">No password needed: we email you a link that signs you in.</p>
    </form>
  );
}
