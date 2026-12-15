import { expect, type Locator, type Page } from "@playwright/test";
import { splitClock } from "../../lib/domain/units";

/**
 * The MIN and SEC fields of a ClockInput labelled `label` (e.g. "Duration", "WARM-UP duration").
 * Only visible fields match: after client-side navigation (e.g. "EDIT IT") the
 * previous slip can stay mounted but hidden, with identically labelled inputs.
 */
export function clockFields(
  scope: Page | Locator,
  label: string,
  wrap: (l: Locator) => Locator = (l) => l.filter({ visible: true }),
) {
  return {
    min: wrap(scope.getByLabel(`${label} minutes`, { exact: true })),
    sec: wrap(scope.getByLabel(`${label} seconds`, { exact: true })),
  };
}

type Fields = ReturnType<typeof clockFields>;

/** Types a clock value ("31:04", "1:27:00", "43") into the MIN and SEC fields. */
export async function fillClock(fields: Fields, value: string) {
  const { min, sec } = splitClock(value);
  await fields.min.fill(min);
  await fields.sec.fill(sec);
}

export async function expectClock(fields: Fields, value: string) {
  const { min, sec } = splitClock(value);
  await expect(fields.min).toHaveValue(min);
  await expect(fields.sec).toHaveValue(sec);
}
