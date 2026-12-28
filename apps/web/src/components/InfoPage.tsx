import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { supportEmail } from "../lib/support";
import { Card, SecondaryButton, Wordmark } from "./ui";

/** Plain reading page for the privacy notice and support; open to everyone, no account needed. */
export function InfoPage({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const navigate = useNavigate();
  const firstPage = useLocation().key === "default"; // opened directly, so there is nothing to go back to
  const back = () => (firstPage ? navigate("/") : navigate(-1));
  return (
    <div className="paper-grid min-h-screen bg-bg">
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" aria-label="Plyntiq home">
            <Wordmark />
          </Link>
          <SecondaryButton onClick={back}>Back</SecondaryButton>
        </div>
        <Card>
          <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
          {note && <p className="mt-2 text-sm text-ink-2">{note}</p>}
          <div className="mt-6 space-y-6 leading-relaxed text-ink-2">{children}</div>
        </Card>
      </main>
    </div>
  );
}

export function InfoSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      {children}
    </section>
  );
}

/** The support address as a link, or a plain line where none is set (the demo, local development). */
export function SupportEmail() {
  const email = supportEmail();
  if (!email) return <>This copy of Plyntiq has no support email.</>;
  return (
    <a href={`mailto:${email}`} className="font-semibold text-accent underline">
      {email}
    </a>
  );
}

/** Small links to the privacy notice and support, for page footers. */
export function InfoLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="Privacy and support" className={`flex gap-5 text-sm ${className}`}>
      <Link to="/privacy" className="underline">Privacy</Link>
      <Link to="/support" className="underline">Support</Link>
    </nav>
  );
}
