import Link from "next/link";
import { Suspense } from "react";
import { ExerciseGrowthList } from "@/components/progress/exercise-growth";
import { RunningOverview } from "@/components/progress/running-progress";
import { buildRunningProgress } from "@/lib/domain/running-progress";
import { BackButton } from "@/components/ui";
import { requirePageSession } from "@/lib/activities/page-data";
import { loadPeriodMarks } from "@/lib/cycle/repo";
import { sessionRange } from "@/lib/domain/progress-periods";
import { listExerciseHistories, listRunningHistory } from "@/lib/progress/repo";

/** Where the back button goes: the screen that linked here (Profile or Regulars), else Home. */
const BACK: Record<string, { href: string; label: string }> = {
  profile: { href: "/profile", label: "Back to profile" },
  regulars: { href: "/regulars", label: "Back to regulars" },
};

function Header({ from }: { from?: string }) {
  const back = (from && Object.hasOwn(BACK, from) ? BACK[from] : undefined) ?? { href: "/", label: "Back to home" };
  return (
    <>
      <div className="flex items-center justify-between text-xs font-semibold tracking-[0.06em] text-white">
        <BackButton href={back.href} label={back.label} />
        <span>PROGRESS</span>
      </div>
      <h1 className="mt-2.5 font-display text-[40px] leading-[0.95] font-extrabold tracking-tight text-white">
        Your progress
      </h1>
      <p className="mt-1.5 text-xs text-[#E3E9FA]">Exercise by exercise. See how far you’ve come since your first workout.</p>
    </>
  );
}

async function ProgressList() {
  const { supabase, prefs } = await requirePageSession();
  const { data, error } = await listExerciseHistories(supabase);
  if (error) {
    return (
      <p role="alert" className="mt-4 bg-paper p-3 text-xs font-extrabold text-red">
        Could not load your progress. Try again.
      </p>
    );
  }
  const range = sessionRange(data.flatMap((h) => h.sessions));
  const marks = range ? ((await loadPeriodMarks(supabase, range, "progress")).data ?? []) : [];
  if (!data.length) {
    return (
      <div className="mt-3 bg-paper p-4 text-xs leading-relaxed text-ink">
        <p>Your first workout is your starting point. Log an exercise to start its history; log it again to see growth.</p>
        <Link href="/log/strength" className="mt-3 inline-block font-extrabold underline underline-offset-2">LOG A STRENGTH WORKOUT</Link>
      </div>
    );
  }
  return <ExerciseGrowthList histories={data} unit={prefs.units.weight} periodDates={marks.map((m) => m.date)} />;
}

async function RunningSection() {
  const { supabase, prefs } = await requirePageSession();
  const { data, error } = await listRunningHistory(supabase);
  if (error) return <p role="alert" className="mt-4 bg-paper p-3 text-xs font-extrabold text-red">Could not load your running progress. Try again.</p>;
  return <RunningOverview weeks={buildRunningProgress(data, prefs.weekStartsOn)} unit={prefs.units.distance} />;
}

/** Progress overview: running and every logged strength exercise. */
export default function ProgressPage({ searchParams }: PageProps<"/progress">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col px-5 pt-14 pb-12">
      <Suspense fallback={<Header />}>
        <FromHeader searchParams={searchParams} />
      </Suspense>
      <h2 className="mt-6 text-xs font-extrabold tracking-[0.06em] text-white">YOUR EXERCISES · SINCE YOU STARTED</h2>
      <Suspense fallback={<div aria-busy="true" className="mt-4 h-60 animate-pulse bg-paper/40" />}>
        <ProgressList />
      </Suspense>
      <Suspense fallback={<div aria-busy="true" className="mt-4 h-24 animate-pulse bg-paper/40" />}>
        <RunningSection />
      </Suspense>
    </main>
  );
}

async function FromHeader({ searchParams }: { searchParams: PageProps<"/progress">["searchParams"] }) {
  const sp = await searchParams;
  return <Header from={typeof sp.from === "string" ? sp.from : undefined} />;
}
