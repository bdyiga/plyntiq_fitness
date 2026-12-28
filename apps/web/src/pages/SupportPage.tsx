import { Link } from "react-router";
import { InfoPage, InfoSection, SupportEmail } from "../components/InfoPage";

/** Help and contact. Open to everyone: people who can't sign in need it most. */
export function SupportPage() {
  return (
    <InfoPage title="Support">
      <InfoSection title="Get in touch">
        <p>Email: <SupportEmail /></p>
        <p>If something looks wrong, say which screen you were on, what you expected and which phone you use. A screenshot helps.</p>
      </InfoSection>

      <InfoSection title="Your sign-in email didn't arrive">
        <p>Plyntiq is invite-only during the beta, so use the address you were invited with. Check its spelling and your spam folder, then ask for a new email. Only the code in the newest one works.</p>
      </InfoSection>

      <InfoSection title="The link signs in Safari, not the app on your Home Screen">
        <p>Your iPhone keeps the two apart. Type the 6-digit code from the same email in the app instead.</p>
      </InfoSection>

      <InfoSection title="Get a copy of your data, or delete it">
        <p>
          Both are in Settings, under Your data and Delete account. The{" "}
          <Link to="/privacy" className="font-semibold text-accent underline">privacy notice</Link> says what's stored and for how long.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
