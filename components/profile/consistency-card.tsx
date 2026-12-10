import { requirePageSession } from "@/lib/activities/page-data";
import { listActivityDates } from "@/lib/activities/repo";
import { addDays, formatReceiptDate } from "@/lib/domain/dates";

export async function ConsistencyCard() {
  const { supabase, prefs } = await requirePageSession();
  const from = addDays(prefs.today, -27);
  const result = await listActivityDates(supabase, { from, to: prefs.today });
  if (result.error) return <p role="alert" className="mt-5 bg-paper p-4 text-xs">Could not load consistency. Try again.</p>;
  return <ConsistencySummary activityDates={result.data} today={prefs.today} />;
}

export function ConsistencySummary({ activityDates, today }: { activityDates: string[]; today: string }) {
  const from = addDays(today, -27);
  const dates = new Set(activityDates.filter((date) => date >= from && date <= today));
  return (
    <section aria-label="Consistency" className="mt-5 bg-paper p-4 text-ink">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-extrabold tracking-wider">CONSISTENCY</h2>
        <span className="text-[10px] text-muted">LAST 28 DAYS</span>
      </div>
      <p className="mt-2 text-sm"><strong className="font-display text-3xl font-extrabold">{dates.size}</strong> training {dates.size === 1 ? "day" : "days"}</p>
      <div className="mt-3 grid grid-cols-28 gap-1" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => {
          const date = addDays(from, i);
          return <span key={date} title={`${formatReceiptDate(date)}: ${dates.has(date) ? "trained" : "no workout logged"}`} className={`h-3 ${dates.has(date) ? "bg-blue" : "bg-ink/10"}`} />;
        })}
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-muted">Each marked day has a logged workout. Multiple workouts count as one day. Rest days belong here too.</p>
    </section>
  );
}
