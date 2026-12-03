import { parseStoredDraft, type StrengthDraft } from "@/lib/domain/strength-draft";

/** Draft persistence is optional: denied storage must never block logging. */
export function readStrengthDraft(key: string): StrengthDraft | null {
  try {
    return parseStoredDraft(window.localStorage.getItem(key));
  } catch {
    // Some browsers throw even when accessing the localStorage property.
    return null;
  }
}

/** null discards a draft; cleanup failures must not turn a saved workout into an error. */
export function writeStrengthDraft(key: string, draft: StrengthDraft | null): void {
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage full or disabled: keep using the in-memory slip.
  }
}
