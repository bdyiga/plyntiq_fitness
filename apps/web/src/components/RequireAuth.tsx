import { Navigate, Outlet, useLocation } from "react-router";
import { useMe } from "../lib/use-me";

/**
 * UX guard only — the API enforces authorization on every request.
 * Signed-out users go to /login; new athletes first confirm their age and the
 * privacy notice (/welcome), then set up a profile (/onboarding).
 */
export function RequireAuth({ requireProfile = true, requireConsent = true }: { requireProfile?: boolean; requireConsent?: boolean }) {
  const { data: me, isPending, isError } = useMe();
  const location = useLocation();

  if (isPending) return <p className="p-6 text-ink-2">Loading…</p>;
  if (isError) return <p className="p-6 text-danger">We couldn't load your account. Please refresh.</p>;
  if (!me) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (requireConsent && me.user.consentRequired) return <Navigate to="/welcome" replace />;
  if (requireProfile && !me.profile) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}
