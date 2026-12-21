import {
  createShareLinkSchema,
  SHARE_LINK_DAYS,
  SHARE_SCOPES,
  type ShareLinkDto,
  type ShareScope,
} from "@plyntiq/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, queryKeys } from "../lib/api";
import { Button, Card, Field, FormError, SecondaryButton, SelectField } from "./ui";

const SCOPE_IDS = Object.keys(SHARE_SCOPES) as ShareScope[];

function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Read-only links an athlete can give a coach. The athlete picks what each
 * link shows and can turn it off at any time. The full link is shown once,
 * right after it is made, because only a hash of it is stored.
 */
export function CoachSharing() {
  const queryClient = useQueryClient();
  const { data: shares, isLoading } = useQuery({ queryKey: queryKeys.shareLinks, queryFn: api.shareLinks });
  const [error, setError] = useState<string | null>(null);
  const [newLink, setNewLink] = useState<{ label: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.shareLinks });

  const create = useMutation({
    mutationFn: api.createShareLink,
    onSuccess: async (created) => {
      setNewLink({ label: created.share.label, url: `${window.location.origin}${created.path}` });
      setCopied(false);
      await refresh();
    },
    onError: (err) => setError(err.message),
  });

  const remove = useMutation({ mutationFn: api.deleteShareLink, onSuccess: refresh });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const parsed = createShareLinkSchema.safeParse({
      label: String(form.get("label") ?? ""),
      scopes: form.getAll("scopes").map(String),
      expiresInDays: Number(form.get("expiresInDays")),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form");
      return;
    }
    setError(null);
    create.mutate(parsed.data, { onSuccess: () => formEl.reset() });
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function turnOff(share: ShareLinkDto) {
    if (!window.confirm(`Turn off the link for ${share.label}? It stops working right away.`)) return;
    remove.mutate(share.id);
  }

  return (
    <Card>
      <h2 className="font-semibold">Share with a coach</h2>
      <p className="mt-1 text-slate-600">
        Make a read-only link and choose what it shows. Your notes are never shared. You can turn a link off at any time.
      </p>

      {newLink && (
        <div role="status" className="mt-4 space-y-2 rounded-lg bg-emerald-50 p-3 text-sm">
          <p className="font-medium text-emerald-900">
            Link for {newLink.label} is ready. Copy it now: for your security it won't be shown again.
          </p>
          <input readOnly value={newLink.url} aria-label="Share link" className="w-full rounded border border-emerald-200 bg-white px-2 py-1" onFocus={(e) => e.currentTarget.select()} />
          <SecondaryButton onClick={() => copy(newLink.url)}>{copied ? "Copied" : "Copy link"}</SecondaryButton>
        </div>
      )}

      <form onSubmit={onSubmit} className="mt-4 max-w-sm space-y-3" aria-label="New share link">
        <FormError message={error} />
        <Field label="Who is it for?" name="label" placeholder="e.g. Coach Ruiz" maxLength={60} required />
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">What it shows</legend>
          <div className="mt-1 space-y-1">
            {SCOPE_IDS.map((id) => (
              <label key={id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="scopes" value={id} defaultChecked={id !== "workouts"} className="h-4 w-4 accent-emerald-700" />
                {SHARE_SCOPES[id]}
              </label>
            ))}
          </div>
        </fieldset>
        <SelectField label="Link lasts" name="expiresInDays" defaultValue="180">
          {SHARE_LINK_DAYS.map((d) => (
            <option key={d} value={d}>
              {d} days
            </option>
          ))}
        </SelectField>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? "Making link…" : "Make link"}
        </Button>
      </form>

      <h3 className="mt-6 text-sm font-semibold text-slate-800">Your links</h3>
      {isLoading ? (
        <p className="mt-2 text-sm text-slate-500">Loading…</p>
      ) : !shares?.length ? (
        <p className="mt-2 text-sm text-slate-500">No active links.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-200">
          {shares.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="text-sm">
                <p className="font-medium">{s.label}</p>
                <p className="text-slate-600">{s.scopes.map((id) => SHARE_SCOPES[id]).join(", ")}</p>
                <p className="text-slate-500">
                  Lasts until {formatDay(s.expiresAt)} · viewed {s.viewCount} {s.viewCount === 1 ? "time" : "times"}
                </p>
              </div>
              <SecondaryButton onClick={() => turnOff(s)} disabled={remove.isPending}>
                Turn off
              </SecondaryButton>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
