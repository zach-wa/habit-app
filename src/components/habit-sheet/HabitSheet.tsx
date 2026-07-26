"use client";

// Creation & edit sheet (brief §9). The parent mounts this with a `key`
// tied to the editing target (or "new") so opening it for a different
// habit — or switching from edit to create — always starts from fresh
// initial state, rather than this component trying to detect and reset
// that itself.

import { useMemo, useState } from "react";
import { WeekRow } from "@/components/week-row/WeekRow";
import { DayPeriodEditor } from "@/components/habit-sheet/DayPeriodEditor";
import { deriveGroups, editorStateFromGroups, initialEditorState, type EditorDayState } from "@/lib/editor/day-period-groups";
import { buildSchedulePreview, formatRecurrenceLine } from "@/lib/render/schedule-preview";
import { createHabit, deleteHabit, updateHabit } from "@/lib/sync/habit-api";
import { colorForIndex, PALETTE } from "@/lib/types";
import type { CountTextMode, Habit, ScheduleParams, ScheduleVersion, EveryNUnit } from "@/lib/types";
import styles from "./habit-sheet.module.css";

type FrequencyMode = "daily" | "weekly" | "every_n";
type WeeklySubMode = "specific" | "any";

interface Draft {
  name: string;
  color: number | null;
  frequency: FrequencyMode;
  timesPerDay: number;
  weeklySubMode: WeeklySubMode;
  editorState: EditorDayState;
  timesPerWeek: number;
  everyN: number;
  everyUnit: EveryNUnit;
  everyTimesPerPeriod: number;
  starts: string;
}

function draftFromVersion(habit: Habit, version: ScheduleVersion): Draft {
  const base: Draft = {
    name: habit.name,
    color: habit.color,
    frequency: "daily",
    timesPerDay: 1,
    weeklySubMode: "specific",
    editorState: initialEditorState(),
    timesPerWeek: 2,
    everyN: 1,
    everyUnit: "days",
    everyTimesPerPeriod: 1,
    starts: version.effectiveFrom,
  };
  switch (version.params.type) {
    case "daily":
      return { ...base, frequency: "daily", timesPerDay: version.timesPerPeriod };
    case "weekly_any":
      return { ...base, frequency: "weekly", weeklySubMode: "any", timesPerWeek: version.timesPerPeriod };
    case "weekly_days":
      return { ...base, frequency: "weekly", weeklySubMode: "specific", editorState: editorStateFromGroups(version.params.groups) };
    case "every_n":
      return { ...base, frequency: "every_n", everyN: version.params.n, everyUnit: version.params.unit, everyTimesPerPeriod: version.timesPerPeriod, starts: version.params.anchor };
  }
}

function draftToSchedule(draft: Draft): { params: ScheduleParams; timesPerPeriod: number } {
  if (draft.frequency === "daily") {
    return { params: { type: "daily" }, timesPerPeriod: draft.timesPerDay };
  }
  if (draft.frequency === "weekly") {
    if (draft.weeklySubMode === "any") {
      return { params: { type: "weekly_any" }, timesPerPeriod: draft.timesPerWeek };
    }
    const groups = deriveGroups(draft.editorState.dayOn, draft.editorState.merged);
    return { params: { type: "weekly_days", groups }, timesPerPeriod: 1 };
  }
  return { params: { type: "every_n", n: draft.everyN, unit: draft.everyUnit, anchor: draft.starts }, timesPerPeriod: draft.everyTimesPerPeriod };
}

export interface HabitSheetProps {
  token: string;
  today: string;
  usedColors: number[];
  countTextMode: CountTextMode;
  editing?: { habit: Habit; version: ScheduleVersion } | null;
  onClose: () => void;
  onSaved: (habit: Habit, version: ScheduleVersion) => void;
  onArchived?: (habitId: string) => void;
  onDeleted?: (habitId: string) => void;
}

export function HabitSheet({ token, today, usedColors, countTextMode, editing, onClose, onSaved, onArchived, onDeleted }: HabitSheetProps) {
  const [draft, setDraft] = useState<Draft>(() =>
    editing
      ? draftFromVersion(editing.habit, editing.version)
      : {
          name: "",
          color: null,
          frequency: "daily",
          timesPerDay: 1,
          weeklySubMode: "specific",
          editorState: initialEditorState(),
          timesPerWeek: 2,
          everyN: 1,
          everyUnit: "days",
          everyTimesPerPeriod: 1,
          starts: today,
        },
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // The Starts field is creation-only (see the JSX below — it's not even
  // rendered when editing). For an in-progress edit, `draft.starts` is
  // still whatever draftFromVersion populated it with (the *original*
  // habit's start date, frozen from before this edit began) — every_n's
  // `anchor` param must not silently keep reusing that stale value for a
  // *new* schedule version. `effectiveDraft` substitutes `today` for
  // `starts` while editing, consistently for both the save payload and
  // the preview shown while editing (so they never disagree about what
  // "Save changes" would actually produce).
  const effectiveDraft = useMemo(() => (editing ? { ...draft, starts: today } : draft), [draft, editing, today]);

  const scheduleChanged = useMemo(() => {
    if (!editing) return true;
    const next = draftToSchedule(effectiveDraft);
    return JSON.stringify(next.params) !== JSON.stringify(editing.version.params) || next.timesPerPeriod !== editing.version.timesPerPeriod;
  }, [effectiveDraft, editing]);

  const canCreate = draft.name.trim().length > 0 && draft.color !== null;

  async function handleSave() {
    if (!canCreate || draft.color === null) return;
    setSaving(true);
    setError(null);
    try {
      const { params, timesPerPeriod } = draftToSchedule(effectiveDraft);
      if (editing) {
        const result = await updateHabit(token, editing.habit.id, {
          name: draft.name.trim(),
          color: draft.color,
          ...(scheduleChanged ? { schedule: { params, timesPerPeriod }, effectiveFrom: today } : {}),
        });
        onSaved(result.habit, result.version ?? editing.version);
      } else {
        // effectiveFrom is the user's chosen Starts date here, not
        // hardcoded to `today` — backdating this is the whole point of
        // the Starts field, and it must match what draftToSchedule used
        // for every_n's own `anchor` param (both come from draft.starts),
        // or the schedule_version's active-range floor and its own grid
        // anchor would disagree about where periods actually start.
        const result = await createHabit(token, { name: draft.name.trim(), color: draft.color, effectiveFrom: draft.starts, params, timesPerPeriod });
        onSaved(result.habit, result.version);
      }
      onClose();
    } catch {
      setError("Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await updateHabit(token, editing.habit.id, { archived: true });
      onArchived?.(editing.habit.id);
      onClose();
    } catch {
      setError("Couldn't archive. Try again.");
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editing) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await deleteHabit(token, editing.habit.id);
      onDeleted?.(editing.habit.id);
      onClose();
    } catch {
      setError("Couldn't delete. Try again.");
      setDeleting(false);
    }
  }

  const schedule = draftToSchedule(effectiveDraft);
  const preview = buildSchedulePreview(schedule, today);
  const previewColor = draft.color !== null ? colorForIndex(draft.color) : "var(--dim-t)";
  const recurrenceLine = preview.capped ? formatRecurrenceLine(schedule) : null;

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <div className={styles.sheet} onClick={(e) => e.stopPropagation()}>
        <div className={styles.grab} />

        <input
          className={styles.field}
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          placeholder="New habit"
          autoFocus
        />

        <div className={styles.picker}>
          {PALETTE.map((hex, i) => {
            const index = i + 1;
            return (
              <div
                key={index}
                className={`${styles.sw} ${draft.color === index ? styles.swSel : ""} ${usedColors.includes(index) ? styles.swUsed : ""}`}
                style={{ background: hex }}
                onClick={() => setDraft((d) => ({ ...d, color: index }))}
              />
            );
          })}
        </div>

        <Segmented
          options={[
            { value: "daily", label: "Daily" },
            { value: "weekly", label: "Weekly" },
            { value: "every_n", label: "Every…" },
          ]}
          value={draft.frequency}
          onChange={(v) => setDraft((d) => ({ ...d, frequency: v as FrequencyMode }))}
        />

        {draft.frequency === "daily" && (
          <StepLine label="Times per day" value={draft.timesPerDay} min={1} onChange={(v) => setDraft((d) => ({ ...d, timesPerDay: v }))} />
        )}

        {draft.frequency === "weekly" && (
          <>
            <SubSegmented
              options={[
                { value: "specific", label: "Specific days" },
                { value: "any", label: "Any days" },
              ]}
              value={draft.weeklySubMode}
              onChange={(v) => setDraft((d) => ({ ...d, weeklySubMode: v as WeeklySubMode }))}
            />
            {draft.weeklySubMode === "specific" ? (
              <DayPeriodEditor
                state={draft.editorState}
                onToggleDay={(col) =>
                  setDraft((d) => {
                    const dayOn = [...d.editorState.dayOn];
                    dayOn[col] = !dayOn[col];
                    return { ...d, editorState: { ...d.editorState, dayOn } };
                  })
                }
                onToggleGap={(gapIndex) =>
                  setDraft((d) => {
                    const merged = [...d.editorState.merged];
                    merged[gapIndex] = !merged[gapIndex];
                    return { ...d, editorState: { ...d.editorState, merged } };
                  })
                }
              />
            ) : (
              <StepLine label="Times per week" value={draft.timesPerWeek} min={1} onChange={(v) => setDraft((d) => ({ ...d, timesPerWeek: v }))} />
            )}
          </>
        )}

        {draft.frequency === "every_n" && (
          <>
            <div className={styles.stepline}>
              Every
              <div className={styles.stepRight}>
                <Stepper value={draft.everyN} min={1} onChange={(v) => setDraft((d) => ({ ...d, everyN: v }))} />
                <UnitPicker value={draft.everyUnit} onChange={(v) => setDraft((d) => ({ ...d, everyUnit: v }))} />
              </div>
            </div>
            <StepLine label="Times per period" value={draft.everyTimesPerPeriod} min={1} onChange={(v) => setDraft((d) => ({ ...d, everyTimesPerPeriod: v }))} />
          </>
        )}

        {!editing && (
          <div className={styles.stepline}>
            Starts
            <div className={styles.stepRight}>
              <input
                type="date"
                value={draft.starts}
                onChange={(e) => setDraft((d) => ({ ...d, starts: e.target.value }))}
                className={styles.unit}
                style={{ colorScheme: "dark" }}
              />
            </div>
          </div>
        )}

        <div className={styles.prevlbl}>Preview</div>
        <div className={styles.preview}>
          {preview.weeks.map((w) => (
            <div key={w.weekStart} className={styles.pv}>
              <WeekRow segments={w.segments} color={previewColor} todayCol={null} countTextMode={countTextMode} />
            </div>
          ))}
          {recurrenceLine && <div className={styles.recurrenceLine}>{recurrenceLine}</div>}
        </div>

        {error && <p style={{ color: "var(--c01)", fontSize: 12.5, textAlign: "center", marginBottom: 10 }}>{error}</p>}

        <button className={styles.create} disabled={!canCreate || saving} onClick={handleSave}>
          {saving ? "Saving…" : editing ? "Save changes" : "Create habit"}
        </button>

        {editing && (
          <div className={styles.secondaryRow}>
            <button className={styles.archiveBtn} onClick={handleArchive} disabled={saving}>
              Archive
            </button>
            <button className={styles.deleteBtn} onClick={handleDelete} disabled={deleting}>
              {confirmDelete ? "Confirm delete" : "Delete"}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function Segmented({ options, value, onChange }: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className={styles.seg}>
      {options.map((opt) => (
        <div key={opt.value} className={`${styles.segItem} ${value === opt.value ? styles.segItemOn : ""}`} onClick={() => onChange(opt.value)}>
          {opt.label}
        </div>
      ))}
    </div>
  );
}

function SubSegmented({ options, value, onChange }: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className={styles.subseg}>
      {options.map((opt) => (
        <div key={opt.value} className={`${styles.subsegItem} ${value === opt.value ? styles.subsegItemOn : ""}`} onClick={() => onChange(opt.value)}>
          {opt.label}
        </div>
      ))}
    </div>
  );
}

function Stepper({ value, min, max, onChange }: { value: number; min: number; max?: number; onChange: (v: number) => void }) {
  return (
    <div className={styles.stepper}>
      <button className={styles.stepBtn} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <span className={styles.stepValue}>{value}</span>
      <button className={styles.stepBtn} disabled={max !== undefined && value >= max} onClick={() => onChange(max !== undefined ? Math.min(max, value + 1) : value + 1)}>
        +
      </button>
    </div>
  );
}

function StepLine({ label, value, min, max, onChange }: { label: string; value: number; min: number; max?: number; onChange: (v: number) => void }) {
  return (
    <div className={styles.stepline}>
      {label}
      <div className={styles.stepRight}>
        <Stepper value={value} min={min} max={max} onChange={onChange} />
      </div>
    </div>
  );
}

const UNIT_OPTIONS: EveryNUnit[] = ["days", "weeks", "months"];

function UnitPicker({ value, onChange }: { value: EveryNUnit; onChange: (v: EveryNUnit) => void }) {
  function cycle() {
    const idx = UNIT_OPTIONS.indexOf(value);
    onChange(UNIT_OPTIONS[(idx + 1) % UNIT_OPTIONS.length]);
  }
  return (
    <div className={styles.unit} onClick={cycle} style={{ cursor: "pointer" }}>
      {value} <span>▾</span>
    </div>
  );
}
