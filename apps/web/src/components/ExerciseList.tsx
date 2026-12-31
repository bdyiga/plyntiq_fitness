import type { ExerciseDto, WorkoutDto } from "@plyntiq/shared";
import { useState } from "react";
import { Icon } from "./ScreenHeader";
import { inputClass } from "./ui";

interface ExerciseListProps {
  exercises: ExerciseDto[] | undefined;
  failed: boolean;
  /** Exercises from these come first. */
  recent: readonly WorkoutDto[];
  onPick: (x: ExerciseDto) => void;
  /** Shown with a tick mark. */
  isOn?: (x: ExerciseDto) => boolean;
  isOff?: (x: ExerciseDto) => boolean;
}

/** Every exercise, with a search box; the ones used lately on top. */
export function ExerciseList({ exercises, failed, recent, onPick, isOn, isOff }: ExerciseListProps) {
  const [search, setSearch] = useState("");
  const used = new Set(recent.flatMap((w) => w.sets.map((s) => s.exerciseId)));
  const q = search.trim().toLowerCase();
  const shown = [...(exercises ?? [])].sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id))).filter((x) => x.name.toLowerCase().includes(q));
  return (
    <>
      <input type="search" aria-label="Search exercises" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className={inputClass} />
      <ul className="max-h-[44dvh] divide-y divide-line overflow-y-auto rounded-2xl border border-line">
        {shown.map((x) => {
          const on = isOn?.(x);
          return (
            <li key={x.id}>
              <button type="button" aria-pressed={on} disabled={isOff?.(x)} onClick={() => onPick(x)} className={`flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${on ? "bg-surface-2" : ""}`}>
                {x.name}
                {on && <Icon d="M5 12.5l4.5 4.5L19 7.5" className="h-5 w-5 shrink-0" />}
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-4 py-3 text-ink-2">{exercises ? "No match" : failed ? "We couldn't load the exercises. Check your signal." : "Loading…"}</li>}
      </ul>
    </>
  );
}
