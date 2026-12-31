import {
  ATHLETE_STATUSES,
  ATHLETIC_GOALS,
  BENCHMARK_SEXES,
  COMPETITION_LEVELS,
  DISTANCE_UNITS,
  isTrainingOnly,
  SPORT_POSITIONS,
  SPORTS,
  upsertProfileSchema,
  WEIGHT_UNITS,
} from "@plyntiq/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { AuthShell, Button, FormError, SelectField } from "../components/ui";
import { api, queryKeys } from "../lib/api";
import { useMe } from "../lib/use-me";

export function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [error, setError] = useState<string | null>(null);
  const profile = me?.profile;
  const [sportId, setSportId] = useState<string | undefined>(profile?.primarySportId);
  const chosenSport = sportId ?? profile?.primarySportId;
  const positions = SPORT_POSITIONS.filter((p) => p.sportId === chosenSport);
  // Team, level and benchmark questions only make sense with a sport.
  const trainingOnly = isTrainingOnly(chosenSport);

  const save = useMutation({
    mutationFn: api.saveProfile,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.me });
      navigate("/dashboard", { replace: true });
    },
    onError: (err) => setError(err.message),
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = upsertProfileSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) {
      const positionIssue = parsed.error.issues.find((i) => i.path[0] === "positionId");
      setError(positionIssue ? positionIssue.message : "Please answer every required question.");
      return;
    }
    setError(null);
    save.mutate(parsed.data);
  }

  return (
    <AuthShell title="Set up your athlete profile">
      <form onSubmit={onSubmit} className="space-y-6">
        <FormError message={error} />
        <Fieldset
          legend="Primary sport"
          name="primarySportId"
          options={SPORTS}
          defaultValue={profile?.primarySportId}
          onChange={setSportId}
        />
        {trainingOnly && (
          <p className="-mt-3 text-sm text-ink-2">
            Log and track your training like any workout app. Pick a sport any time to compare your sprint and jump with players.
          </p>
        )}
        {positions.length > 0 && (
          <SelectField
            // Remount when the sport changes so a position from the old sport is cleared.
            key={sportId ?? profile?.primarySportId}
            label="Position (optional)"
            name="positionId"
            defaultValue={profile?.positionId ?? ""}
          >
            <option value="">Not set</option>
            {positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
        {!trainingOnly && (
          <>
            <SelectField label="Where are you right now? (optional)" name="athleteStatus" defaultValue={profile?.athleteStatus ?? ""}>
              <option value="">Not set</option>
              {Object.entries(ATHLETE_STATUSES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
            <SelectField label="Team level (optional)" name="competitionLevel" defaultValue={profile?.competitionLevel ?? ""}>
              <option value="">Not set</option>
              {Object.entries(COMPETITION_LEVELS).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
            <div className="space-y-1">
              <SelectField
                label="Compare my tests with (optional)"
                name="benchmarkSex"
                defaultValue={profile?.benchmarkSex ?? ""}
                aria-describedby="benchmark-sex-hint"
              >
                <option value="">Not set</option>
                {Object.entries(BENCHMARK_SEXES).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </SelectField>
              <p id="benchmark-sex-hint" className="text-sm text-ink-2">
                Studies report men and women separately. This only picks which published numbers your readiness score uses.
              </p>
            </div>
          </>
        )}
        <Fieldset
          legend="What do you most want to improve?"
          hint={trainingOnly ? "Your goal shapes what we track." : "Your goal shapes what we track. It isn't tied to your sport."}
          name="primaryGoalId"
          options={ATHLETIC_GOALS}
          defaultValue={profile?.primaryGoalId}
        />
        <Fieldset
          legend="Weight unit"
          name="preferredWeightUnit"
          options={WEIGHT_UNITS.map((u) => ({ id: u, name: u }))}
          defaultValue={profile?.preferredWeightUnit ?? "kg"}
          inline
        />
        <Fieldset
          legend="Distance unit"
          name="preferredDistanceUnit"
          options={DISTANCE_UNITS.map((u) => ({ id: u, name: u }))}
          defaultValue={profile?.preferredDistanceUnit ?? "m"}
          inline
        />
        <Button type="submit" disabled={save.isPending} arrow>
          {save.isPending ? "Saving…" : "Continue"}
        </Button>
      </form>
    </AuthShell>
  );
}

interface FieldsetProps {
  legend: string;
  hint?: string;
  name: string;
  options: readonly { id: string; name: string }[];
  defaultValue?: string | undefined;
  inline?: boolean;
  onChange?: (value: string) => void;
}

function Fieldset({ legend, hint, name, options, defaultValue, inline, onChange }: FieldsetProps) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">{legend}</legend>
      {hint && <p className="text-sm text-ink-2">{hint}</p>}
      <div className={`mt-2 ${inline ? "flex gap-4" : "space-y-2"}`}>
        {options.map((o) => (
          <label key={o.id} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={name}
              value={o.id}
              defaultChecked={o.id === defaultValue}
              onChange={onChange ? () => onChange(o.id) : undefined}
              className="h-4 w-4 accent-accent"
            />
            {o.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
