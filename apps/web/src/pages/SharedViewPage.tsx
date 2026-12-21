import {
  ASSESSMENT_DEFINITIONS,
  ATHLETE_STATUSES,
  ATHLETIC_GOALS,
  COMPETITION_LEVELS,
  SPORT_POSITIONS,
  SPORTS,
  type SharedViewDto,
} from "@plyntiq/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useParams } from "react-router";
import { Card } from "../components/ui";
import { api, ApiRequestError, queryKeys } from "../lib/api";
import { formatDuration, formatNumber, formatTrainingDate, methodLabel } from "../lib/format";
import { CONDITIONING_TYPE_LABELS } from "./ConditioningFormPage";

/**
 * The read-only page a coach opens from an athlete's share link. It needs no
 * account and shows only what the athlete chose to share.
 */
export function SharedViewPage() {
  const token = useParams().token ?? "";
  const { data, error, isLoading } = useQuery({
    queryKey: queryKeys.sharedView(token),
    queryFn: () => api.sharedView(token),
    retry: false,
  });

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <p className="text-lg font-bold tracking-tight text-emerald-800">Plyntiq</p>
      {isLoading ? (
        <p className="text-slate-600">Loading…</p>
      ) : error || !data ? (
        <Card>
          <h1 className="text-xl font-semibold">This link isn't available</h1>
          <p className="mt-2 text-slate-600">
            {error instanceof ApiRequestError && error.status === 404
              ? "The athlete may have turned it off, or it has expired. Ask them for a new link."
              : "Something went wrong. Please try again later."}
          </p>
        </Card>
      ) : (
        <SharedView data={data} />
      )}
    </main>
  );
}

const name = <T extends { id: string; name: string }>(list: readonly T[], id: string | null) =>
  list.find((x) => x.id === id)?.name ?? null;

function SharedView({ data }: { data: SharedViewDto }) {
  const p = data.profile;
  return (
    <>
      <header>
        <h1 className="text-2xl font-semibold">{data.athleteName}</h1>
        <p className="text-sm text-slate-600">
          Shared with {data.label} · read-only · link lasts until {new Date(data.expiresAt).toLocaleDateString()}
        </p>
      </header>

      {p && (
        <Section title="Profile">
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <Item label="Sport" value={name(SPORTS, p.primarySportId)} />
            <Item label="Position" value={name(SPORT_POSITIONS, p.positionId)} />
            <Item label="Goal" value={name(ATHLETIC_GOALS, p.primaryGoalId)} />
            <Item label="Status" value={p.athleteStatus ? ATHLETE_STATUSES[p.athleteStatus] : null} />
            <Item label="Level" value={p.competitionLevel ? COMPETITION_LEVELS[p.competitionLevel] : null} />
          </dl>
        </Section>
      )}

      {data.assessments && (
        <Section title="Sprint and jump results">
          {data.assessments.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-slate-200 text-sm">
              {data.assessments.map((a, i) => (
                <li key={i} className="py-2">
                  <span className="font-medium">{name(ASSESSMENT_DEFINITIONS, a.definitionId)}</span>:{" "}
                  {formatNumber(a.value)} {a.unit} · {methodLabel(a.method)}
                  <span className="block text-slate-500">{formatTrainingDate(a.assessedOn)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {data.workouts && (
        <Section title="Strength workouts">
          {data.workouts.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-slate-200 text-sm">
              {data.workouts.map((w, i) => (
                <li key={i} className="py-2">
                  <p className="font-medium">{formatTrainingDate(w.workoutDate)}</p>
                  <ul className="text-slate-700">
                    {w.sets.map((s, j) => (
                      <li key={j}>
                        {s.exerciseName}: {s.reps} × {formatNumber(s.loadValue)} {s.loadUnit}
                        {s.rpe != null && ` @ RPE ${s.rpe}`}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {data.conditioning && (
        <Section title="Conditioning">
          {data.conditioning.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-slate-200 text-sm">
              {data.conditioning.map((s, i) => (
                <li key={i} className="py-2">
                  <span className="font-medium">{CONDITIONING_TYPE_LABELS[s.type]}</span>: {formatDuration(s.durationS)}
                  {s.distanceValue != null && ` · ${formatNumber(s.distanceValue)} ${s.distanceUnit}`} · session RPE{" "}
                  {s.sessionRpe}
                  <span className="block text-slate-500">{formatTrainingDate(s.sessionDate)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <p className="text-xs text-slate-500">
        Shows the most recent records the athlete chose to share. Their private notes are not included.
      </p>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium">{value ?? "Not set"}</dd>
    </div>
  );
}

function Empty() {
  return <p className="text-sm text-slate-500">Nothing logged yet.</p>;
}
