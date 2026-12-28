import { consentSchema, PRIVACY_POLICY_VERSION } from "@plyntiq/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { AuthShell, Button, FormError } from "../components/ui";
import { api, queryKeys } from "../lib/api";
import { useMe } from "../lib/use-me";

type FieldErrors = Partial<Record<string, string>>;

/** First screen after the first sign-in link: the athlete confirms they are 18+ and accepts the privacy notice. */
export function ConsentPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const save = useMutation({
    mutationFn: api.confirmConsent,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.me });
      navigate(me?.profile ? "/dashboard" : "/onboarding", { replace: true });
    },
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = consentSchema.safeParse({
      adultConfirmed: form.get("adultConfirmed") === "on",
      privacyPolicyVersion: form.get("privacyAccepted") === "on" ? PRIVACY_POLICY_VERSION : "",
    });
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    save.mutate(parsed.data);
  }

  return (
    <AuthShell title="Welcome to Plyntiq">
      <p className="mb-4 text-ink-2">Before you start, please confirm two things.</p>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={save.isError ? "We couldn't save that. Please try again." : null} />
        <Checkbox name="adultConfirmed" label="I am 18 or older" error={fieldErrors.adultConfirmed} />
        <Checkbox
          name="privacyAccepted"
          label="I have read the privacy notice and agree to Plyntiq storing my training data to provide the service"
          error={fieldErrors.privacyPolicyVersion}
        />
        <p className="text-sm">
          <Link to="/privacy" className="font-semibold text-accent underline">Read the privacy notice</Link>
        </p>
        <Button type="submit" disabled={save.isPending} arrow>
          {save.isPending ? "Saving…" : "Continue"}
        </Button>
      </form>
    </AuthShell>
  );
}

function Checkbox({ name, label, error }: { name: string; label: string; error?: string | undefined }) {
  return (
    <div>
      <label className="flex items-start gap-2 text-sm text-ink-2">
        <input type="checkbox" name={name} className="mt-0.5 h-4 w-4 accent-accent" aria-invalid={error ? true : undefined} />
        <span>{label}</span>
      </label>
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}
