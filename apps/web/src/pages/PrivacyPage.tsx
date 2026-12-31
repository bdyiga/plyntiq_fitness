import { PRIVACY_POLICY_VERSION } from "@plyntiq/shared";
import { InfoPage, InfoSection, SupportEmail } from "../components/InfoPage";

const VERSION_DATE = new Date(`${PRIVACY_POLICY_VERSION}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

/**
 * The privacy notice athletes accept after their first sign-in. When a change
 * here matters to athletes, bump PRIVACY_POLICY_VERSION too: everyone is then
 * asked to accept the new version. Keep it in step with docs/privacy.md.
 */
export function PrivacyPage() {
  return (
    <InfoPage title="Privacy notice" note={`Version of ${VERSION_DATE}`}>
      <p>
        Plyntiq is a training log for college athletes, 18 and over. It's run independently and is in beta. You decide what goes in, and
        you can export or delete it any time. There are no ads, and your data is never sold.
      </p>

      <InfoSection title="What Plyntiq stores">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b className="text-ink">Your account:</b> your name and email, that you confirmed you're 18 or older, and which version of this notice you accepted.</li>
          <li><b className="text-ink">Your invite:</b> during the beta, the email address that was invited, until your account is deleted or the invite is taken back.</li>
          <li><b className="text-ink">Your profile:</b> your sport, goal and units. Position, level, team status and men's or women's benchmarks are optional.</li>
          <li><b className="text-ink">Your training:</b> the workouts, conditioning, sprints, jumps and notes you log or import.</li>
          <li><b className="text-ink">Camera-timed sprints:</b> the two still frames you mark, which show you, with the timing and a fingerprint of the video file. The video itself never leaves your phone.</li>
          <li><b className="text-ink">Sign-in records:</b> your IP address and browser type while you're signed in, to keep your account safe. Counts of recent requests, by IP address or a scrambled form of an email address, help block abuse.</li>
        </ul>
        <p>Plyntiq doesn't ask for your date of birth, body measurements or location, and it has no tracking or advertising tools.</p>
      </InfoSection>

      <InfoSection title="What it's used for">
        <p>
          Your data is used to show you your own progress, to sign you in and to keep Plyntiq working. Nothing you log is used for
          advertising.
        </p>
      </InfoSection>

      <InfoSection title="Who can see it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b className="text-ink">You:</b> other athletes can't see your records.</li>
          <li><b className="text-ink">People you share with:</b> anyone who has a coach link or athlete card link you made sees what you chose for it, until it expires or you turn it off. Your notes and email are never on a link.</li>
          <li><b className="text-ink">Plyntiq:</b> the person running it can reach the database to fix problems or answer your request for help.</li>
          <li><b className="text-ink">Cloudflare:</b> runs the app and stores the database. It also keeps short-term technical logs.</li>
          <li><b className="text-ink">Resend:</b> sends the sign-in and account-deletion emails, so it gets your email address and those messages. It gets no training data.</li>
        </ul>
        <p>These companies may handle your data in the United States and other countries.</p>
      </InfoSection>

      <InfoSection title="How long it's kept">
        <p>
          Your records stay until you delete them or your account. Deleting your account removes your data from the app straight away.
          Database backups can hold it for up to 30 more days, and then it's gone.
        </p>
      </InfoSection>

      <InfoSection title="Cookies and what stays on your phone">
        <p>One cookie keeps you signed in. Your light or dark choice is saved in your browser. Nothing follows you to other sites.</p>
        <p>
          So you can log with no signal, your phone or browser also keeps your name, email and profile, your latest workouts, a workout or quick note
          you haven't finished and any workout waiting to be saved. It stays on that device until you sign out or delete your account there.
        </p>
      </InfoSection>

      <InfoSection title="Your choices">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Download everything Plyntiq stores about you in Settings.</li>
          <li>Correct or delete any record in History.</li>
          <li>Turn off a share link in Settings.</li>
          <li>Delete your account in Settings. An email asks you to confirm.</li>
        </ul>
      </InfoSection>

      <InfoSection title="Adults only">
        <p>Plyntiq is for people who are 18 or older. An account that turns out to belong to someone younger will be deleted.</p>
      </InfoSection>

      <InfoSection title="Changes and questions">
        <p>If this notice changes in a way that matters to you, Plyntiq asks you to accept the new version when you next open it.</p>
        <p>Questions about your data: <SupportEmail /></p>
      </InfoSection>
    </InfoPage>
  );
}
