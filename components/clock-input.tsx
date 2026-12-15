"use client";

import { joinClock, splitClock } from "@/lib/domain/units";

interface Props {
  /** id for the minutes field, so an outer <label htmlFor> focuses it. */
  id?: string;
  /** Accessible name prefix: the fields are "<label> minutes" and "<label> seconds". */
  label: string;
  /** Clock-style form value: "31:04", "1:02:03", "43" (bare minutes), ":30" or "". */
  value: string;
  onChange: (value: string) => void;
  /** Clock-style placeholder (e.g. "31:04"); split across both fields. */
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  /** Class applied to each of the two inputs. */
  inputClassName: string;
}

/**
 * Duration / pace entry as separate MIN and SEC fields. Phone numeric keypads
 * have no ":" key, so a single "mm:ss" box only ever let people enter whole
 * minutes. The value is still one clock-style string, so parsing, validation
 * and stored seconds are unchanged.
 */
export function ClockInput({ id, label, value, onChange, placeholder, invalid, describedBy, inputClassName }: Props) {
  const { min, sec } = splitClock(value);
  const ph = placeholder ? splitClock(placeholder) : { min: "", sec: "" };

  return (
    <div className="flex min-w-0 items-center gap-0.5">
      <input
        id={id}
        aria-label={`${label} minutes`}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        inputMode="numeric"
        placeholder={ph.min || "min"}
        value={min}
        // A pasted / desktop-typed "31:04" is taken whole and re-split.
        onChange={(e) => onChange(e.target.value.includes(":") ? e.target.value.trim() : joinClock(e.target.value, sec))}
        className={`${inputClassName} min-w-0 flex-1 text-center`}
      />
      <span aria-hidden="true" className="font-extrabold">
        :
      </span>
      <input
        aria-label={`${label} seconds`}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        inputMode="numeric"
        maxLength={2}
        placeholder={ph.sec || "sec"}
        value={sec}
        onChange={(e) => onChange(joinClock(min, e.target.value.replace(/\D/g, "").slice(0, 2)))}
        className={`${inputClassName} min-w-0 flex-1 text-center`}
      />
    </div>
  );
}
