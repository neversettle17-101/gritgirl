import { Suspense } from "react";
import { RunningProgress } from "@/components/progress/running-progress";
import { BackButton } from "@/components/ui";
import { requirePageSession } from "@/lib/activities/page-data";
import { loadPeriodMarks } from "@/lib/cycle/repo";
import { periodWeeks, sessionRange } from "@/lib/domain/progress-periods";
import { buildRunningProgress } from "@/lib/domain/running-progress";
import { listRunningHistory } from "@/lib/progress/repo";

async function RunningBody() {
  const { supabase, prefs } = await requirePageSession();
  const { data, error } = await listRunningHistory(supabase);
  if (error) return <p role="alert" className="mt-4 bg-paper p-3 text-xs font-extrabold text-red">Could not load your running progress. Try again.</p>;
  const weeks = buildRunningProgress(data, prefs.weekStartsOn);
  const range = sessionRange(data);
  const marks = range ? ((await loadPeriodMarks(supabase, range, "progress")).data ?? []) : [];
  return <RunningProgress weeks={weeks} unit={prefs.units.distance} today={prefs.today} weekStartsOn={prefs.weekStartsOn} periods={periodWeeks(data, marks, prefs.weekStartsOn)} />;
}

export default function RunningProgressPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col px-5 pt-14 pb-12">
      <div className="flex items-center justify-between text-xs font-semibold tracking-[0.06em] text-white">
        <BackButton href="/progress" label="Back to progress" /><span>PROGRESS</span>
      </div>
      <h1 className="mt-2.5 font-display text-[40px] leading-[0.95] font-extrabold tracking-tight text-white">Running progress</h1>
      <p className="mt-1.5 text-xs text-[#E3E9FA]">Every run on the books, week by week.</p>
      <Suspense fallback={<div aria-busy="true" className="mt-4 h-80 animate-pulse bg-paper/40" />}><RunningBody /></Suspense>
    </main>
  );
}
