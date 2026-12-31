import { createBrowserRouter, Navigate, type RouteObject } from "react-router";
import { AppLayout } from "./components/AppLayout";
import { RequireAuth } from "./components/RequireAuth";
import { AssessmentFormPage } from "./pages/AssessmentFormPage";
import { ConditioningFormPage } from "./pages/ConditioningFormPage";
import { ConsentPage } from "./pages/ConsentPage";
import { DeleteAccountPage } from "./pages/DeleteAccountPage";
import { HistoryPage } from "./pages/HistoryPage";
import { LoginPage } from "./pages/LoginPage";
import { LogPage } from "./pages/LogPage";
import { MagicLinkPage } from "./pages/MagicLinkPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { QuickNotePage } from "./pages/QuickNotePage";
import { RegisterPage } from "./pages/RegisterPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SharedViewPage } from "./pages/SharedViewPage";
import { SupportPage } from "./pages/SupportPage";
import { TickListPage } from "./pages/TickListPage";
import { WorkoutEditPage } from "./pages/WorkoutEditPage";

// Chart-heavy screens load on demand, so sign-in and logging stay small and fast.
const landing = () => import("./pages/LandingPage").then((m) => ({ Component: m.LandingPage }));
const dashboard = () => import("./pages/DashboardPage").then((m) => ({ Component: m.DashboardPage }));
const coach = () => import("./pages/CoachPage").then((m) => ({ Component: m.CoachPage }));
const importPage = () => import("./pages/ImportPage").then((m) => ({ Component: m.ImportPage }));
const camera = () => import("./pages/CameraTimingPage").then((m) => ({ Component: m.CameraTimingPage }));
const athleteCard = () => import("./pages/AthleteCardPage").then((m) => ({ Component: m.AthleteCardPage }));
const readiness = () => import("./pages/ReadinessPage").then((m) => ({ Component: m.ReadinessPage }));
const performance = () => import("./pages/PerformancePage").then((m) => ({ Component: m.PerformancePage }));

export const routes: RouteObject[] = [
  { path: "/", lazy: landing },
  { path: "/register", element: <RegisterPage /> },
  { path: "/login", element: <LoginPage /> },
  // Open to everyone, signed in or not.
  { path: "/privacy", element: <PrivacyPage /> },
  { path: "/support", element: <SupportPage /> },
  // Landing pages for emailed links (sign-in and account deletion).
  { path: "/auth/link", element: <MagicLinkPage /> },
  { path: "/account/delete", element: <DeleteAccountPage /> },
  // Read-only coach view; open to anyone holding the link, no account needed.
  { path: "/share/:token", element: <SharedViewPage /> },
  {
    element: <RequireAuth requireConsent={false} requireProfile={false} />,
    children: [{ path: "/welcome", element: <ConsentPage /> }],
  },
  {
    element: <RequireAuth requireProfile={false} />,
    children: [{ path: "/onboarding", element: <OnboardingPage /> }],
  },
  {
    element: <RequireAuth />,
    children: [
      // The whole screen, without the tab bar, so nothing competes with the next set.
      { path: "/workouts/new", element: <TickListPage /> },
      { path: "/workouts/note", element: <QuickNotePage /> },
      {
        element: <AppLayout />,
        children: [
          { path: "/dashboard", lazy: dashboard },
          { path: "/performance", lazy: performance },
          { path: "/readiness", lazy: readiness },
          { path: "/card", lazy: athleteCard },
          { path: "/coach", lazy: coach },
          { path: "/import", lazy: importPage },
          { path: "/log", element: <LogPage /> },
          { path: "/workouts/:id/edit", element: <WorkoutEditPage /> },
          { path: "/conditioning/new", element: <ConditioningFormPage /> },
          { path: "/conditioning/:id/edit", element: <ConditioningFormPage /> },
          { path: "/assessments/new", element: <AssessmentFormPage /> },
          { path: "/assessments/camera", lazy: camera },
          { path: "/assessments/:id/edit", element: <AssessmentFormPage /> },
          { path: "/history", element: <HistoryPage /> },
          { path: "/settings", element: <SettingsPage /> },
        ],
      },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
];

export const router = createBrowserRouter(routes);
