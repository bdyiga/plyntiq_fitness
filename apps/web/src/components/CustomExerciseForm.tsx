import { createExerciseSchema, EXERCISE_CATEGORIES, type ExerciseDto } from "@plyntiq/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, queryKeys } from "../lib/api";
import { Field, FormError, SecondaryButton, SelectField } from "./ui";

export const categoryLabel = (c: string) => c[0]!.toUpperCase() + c.slice(1);

/** Adds one of the athlete's own exercises. Closed until asked for. */
export function CustomExerciseForm({ startName = "", onCreated }: { startName?: string; onCreated: (exercise: ExerciseDto) => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(startName);
  const [category, setCategory] = useState<string>("other");
  const [isLowerBody, setIsLowerBody] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: api.createExercise,
    onSuccess: async (exercise) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.exercises });
      setName("");
      setError(null);
      onCreated(exercise);
    },
    onError: (err) => setError(err.message),
  });

  function add() {
    const parsed = createExerciseSchema.safeParse({ name, category, isLowerBody });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the exercise details");
      return;
    }
    create.mutate(parsed.data);
  }

  // Not a nested <form>: the button submits through a click handler.
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-accent underline">Can't find it? Add your own exercise</summary>
      <div className="mt-3 space-y-3 rounded-lg bg-bg p-3">
        <FormError message={error} />
        <Field label="Exercise name" name="customName" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <SelectField label="Movement" name="customCategory" value={category} onChange={(e) => setCategory(e.target.value)}>
          {EXERCISE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {categoryLabel(c)}
            </option>
          ))}
        </SelectField>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isLowerBody}
            onChange={(e) => setIsLowerBody(e.target.checked)}
            className="h-4 w-4 accent-accent"
          />
          Mainly works the lower body
        </label>
        <SecondaryButton onClick={add} disabled={create.isPending}>
          {create.isPending ? "Adding…" : "Add exercise"}
        </SecondaryButton>
      </div>
    </details>
  );
}
