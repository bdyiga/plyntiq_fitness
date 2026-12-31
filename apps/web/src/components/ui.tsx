import {
  useEffect,
  useRef,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Link, type LinkProps } from "react-router";

export const inputClass =
  "block w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-ink-2/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30";

const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`theme-fade rounded-2xl border border-line bg-surface p-5 sm:p-6 ${className}`}>{children}</div>;
}

const BUTTON_VARIANTS = {
  /** Filled at rest; the sweep plays on press. */
  primary: "sweep sweep-solid",
  /** The sweep pill on a navy (accent) band. */
  inverse: "sweep sweep-inverse",
  /** The sweep pill on a night panel (navy in both themes), as on the landing page. */
  night: "sweep sweep-night",
  secondary: "border border-line-strong bg-surface text-ink transition-colors duration-150 hover:bg-surface-2 active:scale-[0.98]",
  danger: "bg-danger text-on-accent transition-colors duration-150 hover:bg-danger-strong active:scale-[0.98]",
} as const;

type ButtonVariant = keyof typeof BUTTON_VARIANTS;

interface ButtonLookProps {
  /** primary is the sweep pill; use it for the one main action on a screen. */
  variant?: ButtonVariant;
  /** Show the arrow that nudges right; for actions that move forward. */
  arrow?: boolean;
  /** md for forms and cards, lg for landing-page calls to action. */
  size?: "sm" | "md" | "lg";
  /** Stretch to the full width of the container. */
  wide?: boolean;
}

const BUTTON_SIZES = {
  sm: "min-h-10 gap-2 px-4 text-sm",
  md: "min-h-11 gap-2.5 px-5",
  lg: "min-h-13 gap-3 px-[26px] text-[15px]",
} as const;

const isSweep = (v: ButtonVariant) => v === "primary" || v === "inverse" || v === "night";

export function buttonClass({ variant = "primary", size = "md", wide = false }: ButtonLookProps = {}) {
  const base = `inline-flex items-center justify-center rounded-full font-bold disabled:opacity-60 ${isSweep(variant) ? "" : focusRing}`;
  return `${base} ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]} ${wide ? "w-full" : ""}`;
}

/**
 * The label, plus for the sweep pill a second, hidden copy on the fill layer.
 * Screen readers and tests see the label once; the copy is aria-hidden.
 */
function ButtonContent({ children, variant = "primary", arrow }: { children: ReactNode } & ButtonLookProps) {
  const arrowEl = arrow ? (
    <span className="sweep-arrow" aria-hidden="true">
      →
    </span>
  ) : null;
  if (!isSweep(variant)) return <>{children}{arrowEl}</>;
  return (
    <>
      <span>{children}</span>
      {arrowEl}
      <span className="sweep-fill" aria-hidden="true">
        <span>{children}</span>
        {arrow ? <span className="sweep-arrow">→</span> : null}
      </span>
    </>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonLookProps {}

/**
 * Action button. The primary variant is the sweep pill; it stretches to full
 * width unless wide={false}, which suits forms on a phone.
 */
export function Button({ className = "", variant = "primary", arrow = false, size = "md", wide = true, children, ...props }: ButtonProps) {
  return (
    <button className={`${buttonClass({ variant, size, wide })} ${className}`} {...props}>
      <ButtonContent variant={variant} arrow={arrow}>
        {children}
      </ButtonContent>
    </button>
  );
}

type ButtonLinkProps = Omit<LinkProps, "className"> & ButtonLookProps & { className?: string };

/** The same button look on a link, for actions that navigate (Start tracking, Log a workout). */
export function ButtonLink({ className = "", variant = "primary", arrow = false, size = "md", wide = false, children, ...props }: ButtonLinkProps) {
  return (
    <Link className={`${buttonClass({ variant, size, wide })} ${className}`} {...props}>
      <ButtonContent variant={variant} arrow={arrow}>
        {children}
      </ButtonContent>
    </Link>
  );
}

/** For in-page anchors such as "#explore". */
export function ButtonAnchor({ className = "", variant = "primary", arrow = false, size = "md", wide = false, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & ButtonLookProps) {
  return (
    <a className={`${buttonClass({ variant, size, wide })} ${className}`} {...props}>
      <ButtonContent variant={variant} arrow={arrow}>
        {children}
      </ButtonContent>
    </a>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | undefined;
}

export function Field({ label, error, id, ...props }: FieldProps) {
  const inputId = id ?? props.name;
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        className={inputClass}
        {...props}
      />
      {error && (
        <p id={`${inputId}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
      {message}
    </p>
  );
}

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="paper-grid min-h-screen bg-bg">
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
        <Wordmark className="mb-8 justify-center" />
        <Card>
          <h1 className="mb-6 text-2xl font-extrabold tracking-tight">{title}</h1>
          {children}
        </Card>
        <nav aria-label="Privacy and support" className="mt-6 flex justify-center gap-5 text-sm text-ink-2">
          <Link to="/privacy" className="underline">Privacy</Link>
          <Link to="/support" className="underline">Support</Link>
        </nav>
      </main>
    </div>
  );
}

/** Original Plyntiq mark: a rising stride line inside a rounded square. */
export function Wordmark({ className = "", tone = "default" }: { className?: string; tone?: "default" | "night" }) {
  const night = tone === "night";
  return (
    <span className={`flex items-center gap-2 ${night ? "text-night-ink" : "text-ink"} ${className}`}>
      <svg viewBox="0 0 32 32" aria-hidden="true" className="h-7 w-7">
        <rect width="32" height="32" rx="9" className={night ? "fill-sand" : "fill-accent"} />
        <path d="M7 22 L13 16 L17 19 L25 9" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={night ? "stroke-on-sand" : "stroke-on-accent"} />
        <circle cx="25" cy="9" r="2.2" className={night ? "fill-on-sand" : "fill-on-accent"} />
      </svg>
      <span className="text-lg font-extrabold tracking-[0.14em]">PLYNTIQ</span>
    </span>
  );
}

function FieldError({ id, error }: { id: string | undefined; error: string | undefined }) {
  if (!error) return null;
  return (
    <p id={`${id}-error`} className="text-sm text-danger">
      {error}
    </p>
  );
}

/** Outline button for secondary actions; does not stretch to full width. */
export function SecondaryButton({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-10 items-center justify-center rounded-full border border-line-strong bg-surface px-3.5 py-2 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-surface-2 disabled:opacity-60 ${focusRing} ${className}`}
      {...props}
    />
  );
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string | undefined;
  children: ReactNode;
}

export function SelectField({ label, error, id, children, ...props }: SelectFieldProps) {
  const selectId = id ?? props.name;
  return (
    <div className="space-y-1">
      <label htmlFor={selectId} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${selectId}-error` : undefined}
        className={inputClass}
        {...props}
      >
        {children}
      </select>
      <FieldError id={selectId} error={error} />
    </div>
  );
}

interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string | undefined;
}

export function TextAreaField({ label, error, id, ...props }: TextAreaFieldProps) {
  const areaId = id ?? props.name;
  return (
    <div className="space-y-1">
      <label htmlFor={areaId} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      <textarea
        id={areaId}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${areaId}-error` : undefined}
        className={inputClass}
        {...props}
      />
      <FieldError id={areaId} error={error} />
    </div>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">{title}</h1>
      {children}
    </div>
  );
}

/** Pill group for one choice among a few (periods, metrics). Arrow keys move between options. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  wide = false,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  /** null while nothing is chosen yet. */
  value: T | null;
  onChange: (v: T) => void;
  /** Stretch to the full width, options sharing it equally. */
  wide?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`${wide ? "flex" : "inline-flex"} gap-[3px] rounded-full bg-surface-2 p-[3px]`}>
      {options.map((o, i) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          tabIndex={o.id === value || (value === null && i === 0) ? 0 : -1}
          onClick={() => onChange(o.id)}
          onKeyDown={(e) => {
            const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (!d) return;
            e.preventDefault();
            const next = options[(i + d + options.length) % options.length]!;
            onChange(next.id);
            (e.currentTarget.parentElement?.children[(i + d + options.length) % options.length] as HTMLElement | undefined)?.focus();
          }}
          className={`min-h-10 rounded-full text-sm font-bold leading-tight transition-colors duration-150 ${wide ? "min-w-0 flex-1 px-1.5 py-1 max-[360px]:px-0.5 max-[360px]:text-[13px]" : "whitespace-nowrap px-3.5"} ${focusRing} ${
            o.id === value ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Small label for data-quality and status notes. Never colour alone: always has text. */
export function Flag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warn" | "night" }) {
  const look = { neutral: "bg-surface-2 text-ink-2", warn: "bg-highlight text-ink", night: "bg-sand/15 text-sand" }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold ${look}`}>
      {tone !== "neutral" && (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21V4h13l-3 4.5 3 4.5H5" />
        </svg>
      )}
      {children}
    </span>
  );
}

/**
 * Keeps a screen short: the detail waits behind "Show more". Use it for
 * explanations, sources and tables; a warning always keeps a short label
 * outside it. Native <details>, so it works with a keyboard and find-in-page.
 */
export function ShowMore({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "night" }) {
  const night = tone === "night";
  return (
    <details className="group mt-2 text-sm">
      <summary className={`inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-bold [&::-webkit-details-marker]:hidden ${night ? "text-sand" : "text-accent"} ${focusRing} rounded-lg`}>
        <span className="group-open:hidden">Show more</span>
        <span className="hidden group-open:inline">Show less</span>
        <svg viewBox="0 0 12 12" aria-hidden="true" className="h-3 w-3 transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 4l4 4 4-4" />
        </svg>
      </summary>
      <div className={`space-y-2.5 border-t pt-3 leading-relaxed ${night ? "border-night-line/25 text-night-ink-2" : "border-line text-ink-2"}`}>{children}</div>
    </details>
  );
}

/** A panel from the bottom on phones, centred on larger screens. Tapping outside it or pressing Escape closes it. */
export function Sheet({ title, close = "Done", onClose, children }: { title: string; close?: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el || el.open) return;
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
  }, []);
  return (
    <dialog ref={dialog} aria-label={title} className="sheet" onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}>
      <div className="grid gap-4 px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
          <button type="button" onClick={onClose} className="min-h-11 px-1 text-[15px] font-bold text-accent">{close}</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong px-5 py-8 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 text-sm text-ink-2">{children}</div>}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-xl bg-surface-2 ${className}`} />;
}
