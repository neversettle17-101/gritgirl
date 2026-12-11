"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  Dashed,
  FEEL_LABEL,
  FeelPicker,
  FieldError,
  inputClass,
  labelClass,
  PrintBar,
  printButtonClass,
  PrinterIcon,
  SlipHeader,
} from "@/components/ui";
import { FromRegularBanner, RegularOffer, useRegularOffer } from "@/components/regulars/slip-regular";
import { ApiError, createActivity, replaceActivity } from "@/lib/client/api";
import { activityLabel, type RunKind } from "@/lib/domain/activity-types";
import {
  addTempoRepeat,
  cardioFormToPayload,
  newCardioForm,
  stepDistance,
  summarizeTempoForm,
  type CardioForm,
  type ResolvedSegment,
  type RunSegmentDraft,
} from "@/lib/domain/cardio-form";
import type { TemplateDetail } from "@/lib/domain/template-types";
import { cardioFormDiffers, templateToCardioForm } from "@/lib/domain/templates";
import {
  formatClock,
  formatDistance,
  formatMinutes,
  formatPace,
  parseDecimal,
  parseDuration,
  toMetres,
  type DistanceUnit,
} from "@/lib/domain/units";
import { uuid } from "@/lib/uuid";

const RUN_TEMPLATES: { kind: RunKind; label: string; hint: string }[] = [
  { kind: "regular", label: "RUN", hint: "just a run" },
  { kind: "long", label: "LONG RUN", hint: "steady miles" },
  { kind: "tempo", label: "TEMPO", hint: "warm-up · run / recover repeats · cool-down" },
];

const segCell =
  "h-10 w-full min-w-0 border-2 border-ink bg-white px-2 text-center text-sm font-extrabold outline-none placeholder:font-normal placeholder:text-muted/70 focus-visible:ring-2 focus-visible:ring-blue aria-[invalid=true]:border-red aria-[invalid=true]:bg-red/10";

interface SegmentRowProps {
  title: string;
  ariaPrefix?: string;
  muted?: boolean;
  placeholders?: { distance?: string; duration?: string; pace?: string };
  draft: RunSegmentDraft;
  resolved: ResolvedSegment;
  unit: DistanceUnit;
  errorPrefix: string;
  errors: Record<string, string>;
  onChange: (patch: Partial<RunSegmentDraft>) => void;
  onRemove?: () => void;
}

function SegmentRow({
  title,
  ariaPrefix,
  muted,
  placeholders,
  draft,
  resolved,
  unit,
  errorPrefix,
  errors,
  onChange,
  onRemove,
}: SegmentRowProps) {
  const labelPrefix = ariaPrefix ?? title;
  const rowErrors = ["distance", "duration", "pace"]
    .map((f) => errors[`${errorPrefix}.${f}`])
    .filter(Boolean);
  const distPlaceholder =
    resolved.derived === "distance" && resolved.derivedDisplay ? resolved.derivedDisplay : (placeholders?.distance ?? "0.0");
  const durPlaceholder =
    resolved.derived === "duration" && resolved.derivedDisplay ? resolved.derivedDisplay : (placeholders?.duration ?? "10:00");
  const pacePlaceholder =
    resolved.derived === "pace" && resolved.derivedDisplay ? resolved.derivedDisplay : (placeholders?.pace ?? "5:00");

  return (
    <div className="py-1.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className={`text-[11px] font-extrabold tracking-[0.06em] ${muted ? "text-muted" : "text-ink"}`}>
          {title}
        </span>
        <div className="flex items-center gap-2">
          {resolved.derived && resolved.derivedDisplay ? (
            <span className="text-[10px] font-extrabold text-muted">
              {resolved.derived === "pace"
                ? `= ${resolved.derivedDisplay} /${unit.toUpperCase()}`
                : resolved.derived === "distance"
                  ? `= ${resolved.derivedDisplay} ${unit.toUpperCase()}`
                  : `= ${resolved.derivedDisplay}`}
            </span>
          ) : null}
          {onRemove ? (
            <button
              type="button"
              aria-label={`Remove ${labelPrefix.toLowerCase()}`}
              onClick={onRemove}
              className="flex h-6 items-center border border-red bg-white px-1.5 text-[10px] font-extrabold text-red"
            >
              ×
            </button>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <input
          aria-label={`${labelPrefix} distance in ${unit}`}
          aria-invalid={Boolean(errors[`${errorPrefix}.distance`])}
          inputMode="decimal"
          placeholder={distPlaceholder}
          value={draft.distance}
          onChange={(e) => onChange({ distance: e.target.value })}
          className={segCell}
        />
        <input
          aria-label={`${labelPrefix} duration`}
          aria-invalid={Boolean(errors[`${errorPrefix}.duration`])}
          inputMode="numeric"
          placeholder={durPlaceholder}
          value={draft.duration}
          onChange={(e) => onChange({ duration: e.target.value })}
          className={segCell}
        />
        <input
          aria-label={`${labelPrefix} pace per ${unit}`}
          aria-invalid={Boolean(errors[`${errorPrefix}.pace`])}
          inputMode="numeric"
          placeholder={pacePlaceholder}
          value={draft.pace}
          onChange={(e) => onChange({ pace: e.target.value })}
          className={segCell}
        />
      </div>
      {rowErrors.length ? (
        <p role="alert" className="mt-1 text-[11px] font-extrabold text-red">
          {rowErrors[0]}
        </p>
      ) : null}
    </div>
  );
}

interface Props {
  mode: "new" | "edit";
  type: "running" | "walking";
  /** Optional initial run template for new runs (regular | long | tempo). */
  initialRunKind?: RunKind;
  distanceUnit: DistanceUnit;
  /** new: today's local date and time; edit: the saved activity as a form */
  today?: string;
  nowTime?: string;
  initial?: CardioForm;
  /** new: the regular this slip was rung up from (pre-fills the targets) */
  regular?: TemplateDetail;
}

/** Run / walk order slip (mockup 5): templates for runs, structured tempo segments, derived pace. */
export function CardioSlip({ mode, type, initialRunKind, distanceUnit, today, nowTime, initial, regular }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<CardioForm>(() => {
    if (initial) return initial;
    const o = { id: uuid(), type, runKind: initialRunKind, date: today ?? "", startTime: nowTime };
    return regular ? templateToCardioForm(regular, o, distanceUnit) : newCardioForm(o);
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const changed = regular ? cardioFormDiffers(form, distanceUnit, regular) : false;
  const offer = useRegularOffer(regular, changed);

  const set = <K extends keyof CardioForm>(k: K, v: CardioForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const isRunning = form.type === "running";
  const isTempo = isRunning && form.runKind === "tempo";
  const label = activityLabel(form);
  const word = form.type === "walking" ? "walk" : form.runKind === "long" ? "long run" : form.runKind === "tempo" ? "tempo run" : "run";
  const unit = distanceUnit.toUpperCase();

  const tempoSummary = isTempo ? summarizeTempoForm(form, distanceUnit) : null;
  const durationSec = isTempo ? tempoSummary!.totalDurationSec : parseDuration(form.duration, "minutes");
  const distanceNum = parseDecimal(form.distance);
  const distanceM = isTempo
    ? tempoSummary!.totalDistanceM
    : distanceNum === null
      ? null
      : toMetres(distanceNum, distanceUnit);
  const pace = formatPace(durationSec, distanceM, distanceUnit);

  const updateRepeat = (key: string, part: "run" | "recover", patch: Partial<RunSegmentDraft>) =>
    setForm((f) => ({
      ...f,
      repeats: f.repeats.map((r) => (r.key === key ? { ...r, [part]: { ...r[part], ...patch } } : r)),
    }));

  const removeRepeat = (key: string) =>
    setForm((f) => ({
      ...f,
      repeats: f.repeats.length > 1 ? f.repeats.filter((r) => r.key !== key) : f.repeats,
    }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const r = cardioFormToPayload(form, distanceUnit);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    if (mode === "new" && !offer.check()) return;
    setSaving(true);
    try {
      let payload = r.payload;
      if (mode === "new") {
        const reg = await offer.apply(payload);
        if (!reg.ok) {
          setSaving(false);
          setFormError(reg.message);
          return;
        }
        payload = { ...payload, templateId: reg.templateId };
      }
      const saved = mode === "new" ? await createActivity(payload) : await replaceActivity(payload);
      router.push(`/activities/${saved.id}?printed=1`);
    } catch (err) {
      setSaving(false);
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setFormError(err.message);
      } else {
        setFormError("Something went wrong. Try again.");
      }
    }
  }

  const errId = (k: string) => (errors[k] ? `err-${k}` : undefined);
  const summaryDistance = distanceM ? `${formatDistance(distanceM, distanceUnit)} ${unit}` : "";
  const commentsPlaceholder =
    form.type === "walking"
      ? "park loop, errands, good podcast…"
      : form.runKind === "long"
        ? "fuel, water stops, negative split…"
        : form.runKind === "tempo"
          ? "splits felt controlled, windy on repeat 3…"
          : "hills, headwind, new shoes…";

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col px-5 pt-14 pb-36">
      <SlipHeader
        back={mode === "edit" ? `/activities/${form.id}` : "/"}
        title={
          mode === "edit" ? (
            <>
              Fixing the
              <br />
              order
            </>
          ) : (
            <>
              One {word},
              <br />
              coming up
            </>
          )
        }
      />

      <form
        id="cardio-slip"
        onSubmit={submit}
        noValidate
        className="mt-4 bg-paper p-4 text-xs text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]"
      >
        {regular ? <FromRegularBanner name={regular.name} /> : null}
        {mode === "edit" ? (
          <div role="group" aria-label="Type" className="-m-1 mb-3 flex gap-2">
            {(["running", "walking"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={form.type === t}
                onClick={() => set("type", t)}
                className={`h-9 flex-1 border-2 border-ink font-extrabold ${form.type === t ? "bg-ink text-white" : "bg-white"}`}
              >
                {t === "running" ? "RUN" : "WALK"}
              </button>
            ))}
          </div>
        ) : null}

        {isRunning ? (
          <>
            <div className={labelClass}>RUN TEMPLATE</div>
            <div role="group" aria-label="Run template" className="mt-1.5 flex gap-1.5">
              {RUN_TEMPLATES.map((tpl) => {
                const active = form.runKind === tpl.kind;
                return (
                  <button
                    key={tpl.kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      set("runKind", tpl.kind);
                      setErrors({});
                    }}
                    className={`h-9 flex-1 border-2 border-ink text-[11px] font-extrabold ${
                      active ? "bg-ink text-white" : "bg-white text-ink"
                    }`}
                  >
                    {tpl.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[10px] text-muted">
              {RUN_TEMPLATES.find((t) => t.kind === form.runKind)?.hint}
            </p>
            <Dashed className="my-3.5" />
          </>
        ) : null}

        {isTempo && tempoSummary ? (
          <>
            <div className="grid grid-cols-3 gap-1.5 border-b-2 border-dashed border-ink pb-1.5 text-center text-[10px] font-extrabold text-muted">
              <span>DIST ({unit})</span>
              <span>TIME</span>
              <span>PACE (/{unit})</span>
            </div>
            <p className="mt-1 text-[10px] text-muted">
              Enter any two per block (e.g. distance + pace) to calculate the third.
            </p>

            <div className="mt-2">
              <SegmentRow
                title="WARM-UP"
                draft={form.warmup}
                resolved={tempoSummary.warmup}
                unit={distanceUnit}
                errorPrefix="warmup"
                errors={errors}
                onChange={(patch) => setForm((f) => ({ ...f, warmup: { ...f.warmup, ...patch } }))}
              />
            </div>

            <Dashed className="my-2.5" />
            <div className="flex items-center justify-between">
              <span className={labelClass}>TEMPO REPEATS</span>
              <span className="text-[10px] font-extrabold text-muted">
                {form.repeats.length} {form.repeats.length === 1 ? "REPEAT" : "REPEATS"}
              </span>
            </div>
            <div className="mt-1 divide-y divide-dotted divide-rule">
              {form.repeats.map((rep, i) => (
                <div key={rep.key} className="py-2">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold tracking-[0.06em] text-ink">
                      REPEAT {i + 1}
                    </span>
                    {form.repeats.length > 1 ? (
                      <button
                        type="button"
                        aria-label={`Remove repeat ${i + 1}`}
                        onClick={() => removeRepeat(rep.key)}
                        className="flex h-6 items-center border border-red bg-white px-1.5 text-[10px] font-extrabold text-red"
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                  <div className="border-l-2 border-ink/30 pl-2.5">
                    <SegmentRow
                      title="RUN"
                      ariaPrefix={`REPEAT ${i + 1} RUN`}
                      draft={rep.run}
                      resolved={tempoSummary.repeats[i]!.run}
                      unit={distanceUnit}
                      errorPrefix={`repeats.${i}.run`}
                      errors={errors}
                      onChange={(patch) => updateRepeat(rep.key, "run", patch)}
                    />
                    <SegmentRow
                      title="RECOVER"
                      ariaPrefix={`REPEAT ${i + 1} RECOVER`}
                      muted
                      placeholders={{ distance: "0.0", duration: "2:00", pace: "6:30" }}
                      draft={rep.recover}
                      resolved={tempoSummary.repeats[i]!.recover}
                      unit={distanceUnit}
                      errorPrefix={`repeats.${i}.recover`}
                      errors={errors}
                      onChange={(patch) => updateRepeat(rep.key, "recover", patch)}
                    />
                  </div>
                </div>
              ))}
            </div>
            <FieldError id={errId("repeats")} message={errors.repeats} />
            <button
              type="button"
              onClick={() => setForm((f) => ({ ...f, repeats: addTempoRepeat(f.repeats, uuid()) }))}
              className="mt-2 h-10 w-full border-2 border-dashed border-ink text-xs font-extrabold hover:bg-yellow/40"
            >
              + ADD REPEAT
            </button>

            <Dashed className="my-2.5" />
            <SegmentRow
              title="COOL-DOWN"
              draft={form.cooldown}
              resolved={tempoSummary.cooldown}
              unit={distanceUnit}
              errorPrefix="cooldown"
              errors={errors}
              onChange={(patch) => setForm((f) => ({ ...f, cooldown: { ...f.cooldown, ...patch } }))}
            />

            <Dashed className="my-3.5" />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label htmlFor="total-distance" className={labelClass}>
                  TOTAL DISTANCE ({unit})
                </label>
                <input
                  id="total-distance"
                  aria-label={`Distance in ${distanceUnit}`}
                  aria-invalid={Boolean(errors.distanceM)}
                  aria-describedby={errId("distanceM")}
                  inputMode="decimal"
                  placeholder={
                    tempoSummary.segmentDistanceM
                      ? formatDistance(tempoSummary.segmentDistanceM, distanceUnit)
                      : "auto"
                  }
                  value={form.distance}
                  onChange={(e) => set("distance", e.target.value)}
                  className={inputClass}
                />
                <FieldError id={errId("distanceM")} message={errors.distanceM} />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="duration" className={labelClass}>
                  TOTAL DURATION
                </label>
                <input
                  id="duration"
                  inputMode="numeric"
                  placeholder={
                    tempoSummary.segmentDurationSec ? formatClock(tempoSummary.segmentDurationSec) : "auto"
                  }
                  value={form.duration}
                  aria-invalid={Boolean(errors.durationSec)}
                  aria-describedby={errId("durationSec")}
                  onChange={(e) => set("duration", e.target.value)}
                  className={inputClass}
                />
                <FieldError id={errId("durationSec")} message={errors.durationSec} />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="start-time" className={labelClass}>
                  TIME
                </label>
                <input
                  id="start-time"
                  type="time"
                  value={form.startTime}
                  onChange={(e) => set("startTime", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="date" className={labelClass}>
                  DATE
                </label>
                <input
                  id="date"
                  type="date"
                  value={form.date}
                  aria-invalid={Boolean(errors.date)}
                  aria-describedby={errId("date")}
                  onChange={(e) => set("date", e.target.value)}
                  className={`${inputClass} text-sm`}
                />
                <FieldError id={errId("date")} message={errors.date} />
              </div>
              <div className="col-span-2 flex flex-col gap-1">
                <label htmlFor="hr" className={labelClass}>
                  AVG HEART RATE
                </label>
                <div className="relative">
                  <input
                    id="hr"
                    inputMode="numeric"
                    placeholder="—"
                    value={form.avgHeartRate}
                    aria-invalid={Boolean(errors.avgHeartRate)}
                    aria-describedby={errId("avgHeartRate")}
                    onChange={(e) => set("avgHeartRate", e.target.value)}
                    className={`${inputClass} pr-12`}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] font-extrabold text-muted">
                    BPM
                  </span>
                </div>
                <FieldError id={errId("avgHeartRate")} message={errors.avgHeartRate} />
              </div>
            </div>
            <p className="mt-2.5 flex justify-between font-extrabold" aria-live="polite">
              <span className="text-muted">OVERALL PACE</span>
              <span data-testid="pace">{pace === "—" ? "—" : pace.toUpperCase()}</span>
            </p>
          </>
        ) : (
          <>
            <div className={labelClass} aria-hidden="true">
              QTY · DISTANCE
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Less distance"
                onClick={() => set("distance", stepDistance(form.distance, -0.1))}
                className="size-12 shrink-0 border-2 border-ink bg-white text-[22px] font-extrabold"
              >
                −
              </button>
              <div className="flex min-w-0 items-baseline justify-center">
                <input
                  aria-label={`Distance in ${distanceUnit}`}
                  aria-invalid={Boolean(errors.distanceM)}
                  aria-describedby={errId("distanceM")}
                  inputMode="decimal"
                  placeholder="0.0"
                  value={form.distance}
                  onChange={(e) => set("distance", e.target.value)}
                  className="w-[4.5ch] min-w-0 bg-transparent text-center font-display text-[50px] leading-none font-extrabold outline-none placeholder:text-rule focus-visible:bg-yellow/40"
                />
                <span className="text-sm font-extrabold">{unit}</span>
              </div>
              <button
                type="button"
                aria-label="More distance"
                onClick={() => set("distance", stepDistance(form.distance, 0.1))}
                className="size-12 shrink-0 border-2 border-ink bg-white text-[22px] font-extrabold"
              >
                +
              </button>
            </div>
            <FieldError id={errId("distanceM")} message={errors.distanceM} />

            <Dashed className="my-3.5" />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label htmlFor="duration" className={labelClass}>
                  DURATION
                </label>
                <input
                  id="duration"
                  inputMode="numeric"
                  placeholder="31:04"
                  value={form.duration}
                  aria-invalid={Boolean(errors.durationSec)}
                  aria-describedby={errId("durationSec")}
                  onChange={(e) => set("duration", e.target.value)}
                  className={inputClass}
                />
                <FieldError id={errId("durationSec")} message={errors.durationSec} />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="start-time" className={labelClass}>
                  TIME
                </label>
                <input
                  id="start-time"
                  type="time"
                  value={form.startTime}
                  onChange={(e) => set("startTime", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="date" className={labelClass}>
                  DATE
                </label>
                <input
                  id="date"
                  type="date"
                  value={form.date}
                  aria-invalid={Boolean(errors.date)}
                  aria-describedby={errId("date")}
                  onChange={(e) => set("date", e.target.value)}
                  className={`${inputClass} text-sm`}
                />
                <FieldError id={errId("date")} message={errors.date} />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="hr" className={labelClass}>
                  AVG HEART RATE
                </label>
                <div className="relative">
                  <input
                    id="hr"
                    inputMode="numeric"
                    placeholder="—"
                    value={form.avgHeartRate}
                    aria-invalid={Boolean(errors.avgHeartRate)}
                    aria-describedby={errId("avgHeartRate")}
                    onChange={(e) => set("avgHeartRate", e.target.value)}
                    className={`${inputClass} pr-12`}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] font-extrabold text-muted">
                    BPM
                  </span>
                </div>
                <FieldError id={errId("avgHeartRate")} message={errors.avgHeartRate} />
              </div>
            </div>
            <p className="mt-2.5 flex justify-between font-extrabold" aria-live="polite">
              <span className="text-muted">PACE</span>
              <span data-testid="pace">{pace === "—" ? "—" : pace.toUpperCase()}</span>
            </p>
          </>
        )}

        <Dashed className="mt-3.5 mb-2" />
        <FeelPicker value={form.feel} onChange={(f) => set("feel", f)} />

        <Dashed className="mt-2.5 mb-2" />
        <label htmlFor="notes" className={labelClass}>
          COMMENTS
        </label>
        <textarea
          id="notes"
          rows={2}
          maxLength={2000}
          value={form.notes}
          placeholder={commentsPlaceholder}
          onChange={(e) => set("notes", e.target.value)}
          className="mt-1 w-full border-2 border-ink bg-white p-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-blue"
        />
        <FieldError message={errors.notes} />

        {mode === "new" ? (
          <>
            <Dashed className="mt-2.5 mb-1.5" />
            <RegularOffer regular={regular} changed={changed} offer={offer} />
          </>
        ) : null}

        <Dashed className="my-2" />
        <div className="flex justify-between text-sm font-extrabold">
          <span>
            {label} {summaryDistance}
          </span>
          <span>{formatMinutes(durationSec)}</span>
        </div>
        <div className="text-[11px] text-muted">{form.feel ? `FELT ${FEEL_LABEL[form.feel]}` : "FEEL NOT RUNG UP"}</div>
        {formError ? (
          <p role="alert" className="mt-3 border-2 border-red px-2.5 py-2 font-extrabold text-red">
            {formError}
          </p>
        ) : null}
      </form>

      <PrintBar>
        <button type="submit" form="cardio-slip" disabled={saving} className={printButtonClass}>
          <PrinterIcon />
          {saving ? "PRINTING…" : mode === "edit" ? "REPRINT RECEIPT" : "PRINT RECEIPT"}
        </button>
      </PrintBar>
    </main>
  );
}
