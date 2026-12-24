import { useQueryClient } from "@tanstack/react-query";
import { useState, type ChangeEvent } from "react";
import { Link } from "react-router";
import { Button, Flag, FormError, PageHeader, SecondaryButton, Segmented } from "../components/ui";
import { api, ApiRequestError, queryKeys } from "../lib/api";
import {
  MAX_FILE_BYTES,
  previewAssessments,
  previewConditioning,
  previewWorkouts,
  TEMPLATES,
  type ImportKind,
  type Preview,
} from "../lib/csv-import";
import { useTrainingData } from "../lib/use-training-data";

type AnyPreview = Preview<unknown>;
type Result = { saved: number; skipped: number; failed: { summary: string; message: string }[] };

/**
 * Historical import (spec §16, UI spec §19): upload → validate → preview →
 * confirm → summary. Only rows you confirm are saved, through the normal
 * create endpoints, so every ownership and validation rule still applies.
 */
export function ImportPage() {
  const queryClient = useQueryClient();
  const { data } = useTrainingData();
  const [kind, setKind] = useState<ImportKind>("assessments");
  const [preview, setPreview] = useState<AnyPreview | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const template = TEMPLATES[kind];
  const templateText = `${template.columns.join(",")}\n${template.example}\n`;

  function chooseKind(k: ImportKind) {
    setKind(k);
    setPreview(null);
    setResult(null);
    setFileName(null);
    setError(null);
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    setResult(null);
    setError(null);
    if (!file || !data) return;
    if (file.size > MAX_FILE_BYTES) return setError("That file is over 1 MB. Split it into smaller files.");
    if (!/\.csv$/i.test(file.name) && !/csv|text\/plain/.test(file.type)) return setError("Choose a .csv file.");
    const text = await file.text();
    if (text.includes("\u0000")) return setError("That doesn't look like a text CSV file.");
    setFileName(file.name);
    setPreview(
      kind === "assessments"
        ? previewAssessments(text, data.assessments)
        : kind === "conditioning"
          ? previewConditioning(text, data.conditioning)
          : previewWorkouts(text, data.workouts, data.exercises),
    );
  }

  const valid = preview?.rows.filter((r) => r.input && (includeDuplicates || !r.duplicate)) ?? [];

  async function confirm() {
    if (!preview) return;
    setBusy(true);
    const out: Result = { saved: 0, skipped: preview.rows.length - valid.length, failed: [] };
    for (const r of valid) {
      try {
        if (preview.kind === "assessments") await api.createAssessment(r.input as never);
        else if (preview.kind === "conditioning") await api.createConditioning(r.input as never);
        else await api.createWorkout(r.input as never);
        out.saved += 1;
      } catch (e) {
        out.failed.push({ summary: r.summary, message: e instanceof ApiRequestError ? e.message : "Couldn't save" });
      }
    }
    setBusy(false);
    setResult(out);
    setPreview(null);
    await queryClient.invalidateQueries();
  }

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(templateText);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const templateHref = `data:text/csv;charset=utf-8,${encodeURIComponent(templateText)}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Import past records" />
      <p className="max-w-2xl text-ink-2">
        Bring in history from a spreadsheet. Pick what you're importing, fill in the template, and upload it. You'll see every row before anything is saved.
      </p>

      <Segmented
        wide
        label="What you're importing"
        options={(Object.keys(TEMPLATES) as ImportKind[]).map((k) => ({ id: k, label: TEMPLATES[k].label }))}
        value={kind}
        onChange={chooseKind}
      />

      <section aria-labelledby="tpl" className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <h2 id="tpl" className="font-bold">1. Use the template</h2>
        <pre className="tabular overflow-x-auto rounded-xl bg-surface-2 p-3 text-sm">{templateText}</pre>
        <p className="text-sm text-ink-2">{template.help} Dates are YYYY-MM-DD.</p>
        <div className="flex flex-wrap gap-2">
          <a href={templateHref} download={`plyntiq-${kind}-template.csv`} className="inline-flex min-h-10 items-center rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm font-semibold hover:bg-surface-2">
            Download template
          </a>
          <SecondaryButton onClick={copyTemplate}>{copied ? "Copied" : "Copy template"}</SecondaryButton>
        </div>
      </section>

      <section aria-labelledby="upl" className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <h2 id="upl" className="font-bold">2. Upload your file</h2>
        <label htmlFor="csv-file" className="block text-sm font-semibold">CSV file, up to 1 MB and 1,000 rows</label>
        <input
          id="csv-file"
          type="file"
          accept=".csv,text/csv"
          onChange={onFile}
          disabled={!data}
          className="block w-full text-sm file:mr-3 file:min-h-10 file:rounded-xl file:border-0 file:bg-accent file:px-4 file:font-semibold file:text-on-accent"
        />
        <FormError message={error ?? preview?.fileError ?? null} />
      </section>

      {preview && !preview.fileError && (
        <section aria-labelledby="prev" className="space-y-3 rounded-2xl border border-line bg-surface p-5">
          <h2 id="prev" className="font-bold">3. Check and confirm</h2>
          <p className="text-sm text-ink-2">
            {fileName}: {preview.rows.length} {preview.rows.length === 1 ? "record" : "records"},{" "}
            {preview.rows.filter((r) => r.errors.length).length} with problems, {preview.rows.filter((r) => r.duplicate).length} possible duplicates.
          </p>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {preview.rows.map((r) => (
              <li key={r.lines.join("-")} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5 text-sm">
                <span>
                  <span className="tabular block font-semibold">{r.summary}</span>
                  <span className="text-xs text-ink-2">Line {r.lines.join(", ")}</span>
                  {r.errors.map((e) => <span key={e} className="block text-danger">{e}</span>)}
                </span>
                {r.errors.length ? <Flag tone="warn">Won't import</Flag> : r.duplicate ? <Flag tone="warn">Possible duplicate</Flag> : <Flag>Ready</Flag>}
              </li>
            ))}
          </ul>
          {preview.rows.some((r) => r.duplicate && r.input) && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={includeDuplicates} onChange={(e) => setIncludeDuplicates(e.target.checked)} className="h-4 w-4 accent-accent" />
              Import possible duplicates too
            </label>
          )}
          <Button type="button" onClick={confirm} disabled={busy || valid.length === 0}>
            {busy ? "Importing…" : `Import ${valid.length} ${valid.length === 1 ? "record" : "records"}`}
          </Button>
        </section>
      )}

      {result && (
        <section role="status" className="space-y-2 rounded-2xl bg-highlight p-5">
          <h2 className="font-bold">Import finished</h2>
          <p className="text-sm">
            Saved {result.saved}, skipped {result.skipped}{result.failed.length ? `, failed ${result.failed.length}` : ""}.{" "}
            <Link to="/history" className="font-semibold text-accent underline">See them in History</Link>
          </p>
          {result.failed.map((f) => <p key={f.summary} className="text-sm text-danger">{f.summary}: {f.message}</p>)}
        </section>
      )}
    </div>
  );
}
