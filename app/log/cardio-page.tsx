import { Suspense } from "react";
import { CardioSlip } from "@/components/cardio-slip";
import { requirePageSession } from "@/lib/activities/page-data";
import { timeIn } from "@/lib/domain/dates";
import { regularForSlip } from "@/lib/templates/page-data";
import { RUN_KINDS, type RunKind } from "@/lib/validation/activities";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function parseRunKind(raw: string | string[] | undefined): RunKind | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return RUN_KINDS.find((k) => k === value);
}

async function Slip({ type, searchParams }: { type: "running" | "walking"; searchParams: SearchParams }) {
  const [{ supabase, prefs }, sp] = await Promise.all([requirePageSession(), searchParams]);
  const regular = await regularForSlip(supabase, sp.regular, "cardio");
  const slipType = regular && regular.type !== "strength" ? regular.type : type;
  const initialRunKind = slipType === "running" ? parseRunKind(sp.kind) : undefined;
  return (
    <CardioSlip
      key={regular?.id ?? initialRunKind ?? "fresh"}
      mode="new"
      type={slipType}
      initialRunKind={initialRunKind}
      distanceUnit={prefs.units.distance}
      today={prefs.today}
      nowTime={timeIn(prefs.timezone)}
      regular={regular}
    />
  );
}

/** Shared by /log/run and /log/walk. `?regular=<id>` rings up a saved regular. */
export function CardioLogPage({ type, searchParams }: { type: "running" | "walking"; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<SlipSkeleton />}>
      <Slip type={type} searchParams={searchParams} />
    </Suspense>
  );
}

export function SlipSkeleton() {
  return (
    <main className="mx-auto w-full max-w-xl px-5 pt-14" aria-busy="true">
      <div className="mt-24 h-[520px] animate-pulse bg-paper/40" />
    </main>
  );
}
