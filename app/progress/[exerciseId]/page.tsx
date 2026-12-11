import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExerciseGrowthDetail } from "@/components/progress/exercise-growth";
import { BackButton } from "@/components/ui";
import { requirePageSession } from "@/lib/activities/page-data";
import { loadPeriodMarks } from "@/lib/cycle/repo";
import { sessionRange } from "@/lib/domain/progress-periods";
import { getExerciseHistory, getExerciseName } from "@/lib/progress/repo";
import { uuidParam } from "@/lib/validation/activities";

function Header({ name }: { name?: string }) {
  return (
    <>
      <div className="flex items-center justify-between text-xs font-semibold tracking-[0.06em] text-white">
        <BackButton href="/progress" label="Back to progress" />
        <span>PROGRESS</span>
      </div>
      <h1 className="mt-2.5 font-display text-[36px] leading-[0.95] font-extrabold tracking-tight break-words text-white">
        {name ?? " "}
      </h1>
    </>
  );
}

async function ProgressBody({ params }: { params: PageProps<"/progress/[exerciseId]">["params"] }) {
  const { exerciseId } = await params;
  if (!uuidParam.safeParse(exerciseId).success) notFound();
  const { supabase, prefs } = await requirePageSession();
  const { data: history, error } = await getExerciseHistory(supabase, exerciseId);
  if (error) throw new Error("Could not load your progress");
  const unit = prefs.units.weight;

  if (!history) {
    const name = await getExerciseName(supabase, exerciseId);
    if (!name) notFound();
    return (
      <>
        <Header name={name} />
        <p role="status" className="mt-4 bg-paper p-3 text-xs leading-relaxed text-ink">
          Nothing logged for this one yet. Your first workout will be your starting point. Log it again to see growth.
        </p>
        <Link
          href="/log/strength"
          className="mt-4 flex h-[54px] items-center justify-center bg-ink text-sm font-extrabold tracking-[0.04em] text-white"
        >
          LOG A STRENGTH WORKOUT
        </Link>
      </>
    );
  }

  const range = sessionRange(history.sessions);
  const marks = range ? await loadPeriodMarks(supabase, range, "progress") : null;
  return (
    <>
      <Header name={history.name} />
      <p className="mt-2 text-xs text-[#E3E9FA]">Your starting point, your latest performance, your growth.</p>
      <ExerciseGrowthDetail history={history} unit={unit} today={prefs.today} periodDates={marks?.data?.map((m) => m.date) ?? []} />
    </>
  );
}

/** First versus latest performance, with every workout and its recorded sets. */
export default function ExerciseProgressPage({ params }: PageProps<"/progress/[exerciseId]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col px-5 pt-14 pb-12">
      <Suspense
        fallback={
          <>
            <Header />
            <div aria-busy="true" className="mt-4 h-80 animate-pulse bg-paper/40" />
          </>
        }
      >
        <ProgressBody params={params} />
      </Suspense>
    </main>
  );
}
