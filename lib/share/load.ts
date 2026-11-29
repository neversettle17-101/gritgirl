import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listActivities, listActivityDates, type UserPrefs } from "@/lib/activities/repo";
import type { DbError } from "@/lib/api/http";
import { buildBoard, resolveRange, streakWindow } from "@/lib/domain/board";
import { buildWeekShare, type WeekShare } from "@/lib/domain/week-share";

/**
 * The shareable statement for the week containing `date`, read through the
 * signed-in user's RLS-scoped client, so it can only ever be their own week.
 *
 * Builds the board itself instead of calling loadBoard: the share never needs
 * (and so never queries) cycle or period data.
 */
export async function loadWeekShare(
  supabase: SupabaseClient,
  prefs: Pick<UserPrefs, "today" | "weekStartsOn" | "units">,
  date: string,
): Promise<{ data: WeekShare; error: null } | { data: null; error: DbError }> {
  const range = resolveRange("week", date, prefs.weekStartsOn);
  const [acts, dates] = await Promise.all([
    listActivities(supabase, { from: range.from, to: range.to }),
    listActivityDates(supabase, streakWindow(range, prefs.today)),
  ]);
  if (acts.error) return { data: null, error: acts.error };
  if (dates.error) return { data: null, error: dates.error };
  const board = buildBoard({ range, today: prefs.today, activities: acts.data, streakDates: dates.data });
  return { data: buildWeekShare({ board, activities: acts.data, units: prefs.units }), error: null };
}
