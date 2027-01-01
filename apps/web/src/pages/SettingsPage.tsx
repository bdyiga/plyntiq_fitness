import { isTrainingOnly } from "@plyntiq/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { CoachSharing } from "../components/CoachSharing";
import { InfoLinks, SupportEmail } from "../components/InfoPage";
import { Button, ButtonLink, Card, FormError, Segmented } from "../components/ui";
import { downloadExport } from "../lib/export";
import { signOut } from "../lib/leaving";
import { setThemePreference, useThemePreference, type ThemePreference } from "../lib/theme";
import { authClient } from "../lib/auth-client";
import { useMe } from "../lib/use-me";

export function SettingsPage() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSent, setDeleteSent] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const theme = useThemePreference();

  async function leave() {
    if (!me) return;
    setSigningOut(true);
    const problem = await signOut(me.user.id, queryClient);
    setSigningOut(false);
    if (problem === null) navigate("/", { replace: true });
    else setSignOutError(problem ?? null);
  }

  async function requestDeletion() {
    setDeleteError(null);
    const { error } = await authClient.deleteUser({});
    if (error) {
      setDeleteError(
        error.status === 429
          ? "Too many requests. Please wait a few minutes."
          : error.status === 503
            ? "Plyntiq can't send any more emails today. Please try again tomorrow."
            : "We couldn't send the email. Please try again.",
      );
      return;
    }
    setDeleteSent(true);
  }

  async function exportData() {
    setExporting(true);
    setExportError(null);
    try {
      await downloadExport();
    } catch {
      setExportError("We couldn't build your export. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
      <Card>
        <h2 className="font-semibold">Account</h2>
        <p className="mt-1 text-ink-2">{me?.user.email}</p>
        <div className="mt-4 max-w-xs space-y-3">
          <FormError message={signOutError} />
          <Button type="button" onClick={leave} disabled={signingOut} variant="secondary" wide={false}>
            Sign out
          </Button>
        </div>
      </Card>
      <Card>
        <h2 className="font-semibold">Profile</h2>
        <p className="mt-1 text-ink-2">{isTrainingOnly(me?.profile?.primarySportId) ? "Your sport, goal and units." : "Your sport, position, goal, units and benchmarks."}</p>
        <ButtonLink to="/onboarding" variant="secondary" className="mt-4">Edit profile</ButtonLink>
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
        <FormError message={exportError} />
        <div className="mt-3">
          <Button type="button" variant="secondary" wide={false} disabled={exporting} onClick={exportData}>
            {exporting ? "Preparing your file…" : "Export my data"}
          </Button>
        </div>
      </Card>
      <Card>
        <h2 className="font-semibold">Help and privacy</h2>
        <p className="mt-1 text-ink-2">Questions or problems: <SupportEmail /></p>
        <InfoLinks className="mt-3 font-semibold text-accent" />
      </Card>
      <Card>
        <h2 className="font-semibold text-danger">Delete account</h2>
        <p className="mt-1 text-ink-2">This permanently deletes your account, profile and all of your training records.</p>
        {deleteSent ? (
          <p role="status" className="mt-4 text-ink-2">
            We emailed a link to <span className="font-semibold text-ink">{me?.user.email}</span>. Open it on this device within an hour to
            finish deleting your account. Nothing is deleted until you do.
          </p>
        ) : (
          <div className="mt-4 max-w-sm space-y-3">
            <FormError message={deleteError} />
            <Button type="button" variant="danger" wide={false} onClick={requestDeletion}>
              Email me a link to delete my account
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
