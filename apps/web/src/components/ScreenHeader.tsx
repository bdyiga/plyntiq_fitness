import type { ReactNode } from "react";

/** The navy bar on the full-screen logging steps, which have no tab bar. */
export function ScreenHeader({ title, back, onBack, right, children }: { title: string; back: string; onBack: () => void; right?: ReactNode; children?: ReactNode }) {
  return (
    <header className="night-grid sticky top-0 z-30 bg-night text-night-ink">
      <div className="mx-auto max-w-xl px-4 pb-3 pt-1.5">
        <div className="flex min-h-11 items-center gap-1">
          <button type="button" aria-label={back} onClick={onBack} className="-ml-3 grid h-11 w-11 shrink-0 place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sand">
            <Icon d="M15 5l-7 7 7 7" className="h-6 w-6" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-lg font-extrabold tracking-tight">{title}</h1>
          {right}
        </div>
        {children}
      </div>
    </header>
  );
}

export const Icon = ({ d, className }: { d: string; className: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
