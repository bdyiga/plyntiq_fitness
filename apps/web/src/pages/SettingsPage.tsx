import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { CoachSharing } from "../components/CoachSharing";
import { Button, Card, Field, FormError, Segmented } from "../components/ui";
import { setThemePreference, useThemePreference, type ThemePreference } from "../lib/theme";
import { authClient } from "../lib/auth-client";
import { useMe } from "../lib/use-me";

export function SettingsPage() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const theme = useThemePreference();

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    navigate("/", { replace: true });
  }

  async function deleteAccount(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    if (!window.confirm("Permanently delete your account and all of your training data? This cannot be undone.")) return;
    const { error } = await authClient.deleteUser({ password });
    if (error) {
      setDeleteError("We couldn't delete your account. Check your password and try again.");
      return;
    }
    queryClient.clear();
    navigate("/", { replace: true });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
      <Card>
        <h2 className="font-semibold">Account</h2>
        <p className="mt-1 text-ink-2">{me?.user.email}</p>
        <div className="mt-4 max-w-xs">
          <Button type="button" onClick={signOut} variant="secondary">
            Sign out
          </Button>
        </div>
      </Card>
      <Card>
        <h2 className="font-semibold">Appearance</h2>
        <p className="mt-1 text-ink-2">System follows your device. Your choice is saved in this browser.</p>
        <div className="mt-4">
          <Segmented<ThemePreference>
            label="Theme"
            options={[
              { id: "light", label: "Light" },
              { id: "dark", label: "Dark" },
              { id: "system", label: "System" },
            ]}
            value={theme}
            onChange={setThemePreference}
          />
        </div>
      </Card>
      <CoachSharing />
      <Card>
        <h2 className="font-semibold">Your data</h2>
        <p className="mt-1 text-ink-2">Download everything Plyntiq stores about you as a JSON file.</p>
        <a href="/api/me/export" className="mt-3 inline-block font-medium text-accent underline">
          Export my data
        </a>
      </Card>
      <Card>
        <h2 className="font-semibold text-danger">Delete account</h2>
        <p className="mt-1 text-ink-2">This permanently deletes your account, profile and all of your training records.</p>
        <form onSubmit={deleteAccount} className="mt-4 max-w-sm space-y-3">
          <FormError message={deleteError} />
          <Field label="Confirm with your password" name="password" type="password" autoComplete="current-password" required />
          <Button type="submit" variant="danger">
            Delete my account
          </Button>
        </form>
      </Card>
    </div>
  );
}
