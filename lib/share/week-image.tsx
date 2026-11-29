import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ActivityType } from "@/lib/domain/activity-types";
import { cardioHeading, sessionMix, type ShareDay, type ShareLine, type WeekShare } from "@/lib/domain/week-share";

/**
 * The share image (1080 × 1350, portrait 4:5 for WhatsApp / Instagram): the
 * weekly statement as a paper receipt on the app's blue, drawn by Satori via
 * next/og. Satori only does flexbox, so every multi-child box is display:flex.
 * It draws exactly the WeekShare allowlist, nothing else.
 */
export const SHARE_IMAGE_SIZE = { width: 1080, height: 1350 } as const;

const PAPER = "#FFFDF8";
const INK = "#1B1B1B";
const BLUE = "#2B59C3";
const RED = "#E0412B";
const YELLOW = "#FFE27A";
const MUTED = "#555555";

// Fonts don't depend on the request: read them once per server (JetBrains Mono, OFL).
const fontDir = join(process.cwd(), "assets/fonts");
let fonts: Promise<[Buffer, Buffer]> | null = null;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(join(fontDir, "JetBrainsMono-Regular.ttf")),
    readFile(join(fontDir, "JetBrainsMono-ExtraBold.ttf")),
  ]).catch((e) => {
    fonts = null;
    throw e;
  });
  return fonts;
}

const SEGMENTS: { type: ActivityType; style: Record<string, string | number> }[] = [
  { type: "running", style: { background: INK } },
  { type: "strength", style: { background: RED } },
  { type: "walking", style: { background: PAPER, border: `3px solid ${INK}` } },
];

function Stat({ label, value, unit, grow = 1 }: { label: string; value: string; unit?: string; grow?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flexGrow: grow, flexBasis: 0 }}>
      <div style={{ fontSize: 20, color: MUTED, letterSpacing: 1 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "baseline", marginTop: 6 }}>
        <span style={{ fontSize: value.length > 6 ? 40 : 48, fontWeight: 800, lineHeight: 1 }}>{value}</span>
        {unit ? <span style={{ fontSize: 20, fontWeight: 800, marginLeft: 6 }}>{unit}</span> : null}
      </div>
    </div>
  );
}

function DayRow({ day, max }: { day: ShareDay; max: number }) {
  const label =
    day.state === "active" ? day.items : day.state === "rest" ? "REST DAY · NO CHARGE" : "NOT YET RUNG UP";
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: 50,
        borderBottom: "2px dashed #CCCCCC",
        fontSize: 24,
      }}
    >
      <div style={{ width: 86, fontWeight: 800 }}>{day.label}</div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
        <div style={{ fontSize: 20, color: day.state === "active" ? INK : MUTED }}>{label}</div>
        {day.minutes ? (
          <div style={{ display: "flex", height: 12, marginTop: 6 }}>
            {SEGMENTS.filter((s) => day.minutesByType[s.type]).map((s) => (
              <div
                key={s.type}
                style={{
                  ...s.style,
                  width: `${(day.minutesByType[s.type] / max) * 100}%`,
                  marginRight: 3,
                  boxSizing: "border-box",
                }}
              />
            ))}
          </div>
        ) : null}
      </div>
      <div style={{ width: 120, textAlign: "right", justifyContent: "flex-end", fontWeight: 800, display: "flex" }}>
        {day.state === "upcoming" ? "—" : `${day.minutes}`}
      </div>
    </div>
  );
}

function TopList({ title, lines }: { title: string; lines: ShareLine[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: 1, color: MUTED, marginBottom: 10 }}>{title}</div>
      {lines.map((l, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", marginBottom: 10 }}>
          <div style={{ fontSize: 22, fontWeight: 800, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
            {l.name}
          </div>
          <div style={{ fontSize: 20, marginTop: 2 }}>{l.detail}</div>
        </div>
      ))}
    </div>
  );
}

/** The bottom edge of the receipt, torn (same zig-zag as the app's TornEdge). */
function TornEdge() {
  const teeth = 38;
  const w = 952;
  const step = w / teeth;
  let d = `M0 0 H${w}`;
  for (let i = teeth; i > 0; i -= 1) d += ` L${(i - 0.5) * step} 18 L${(i - 1) * step} 0`;
  return (
    <svg width={w} height={18} viewBox={`0 0 ${w} 18`} style={{ display: "flex" }}>
      <path d={`${d} Z`} fill={PAPER} />
    </svg>
  );
}

export function WeekShareCard({ share }: { share: WeekShare }) {
  const d = share.units.distance.toUpperCase();
  const w = share.units.weight.toUpperCase();
  const max = Math.max(1, ...share.days.map((x) => x.minutes));
  const mix = sessionMix(share);
  const hasTop = share.topLifts.length > 0 || share.topCardio.length > 0;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: BLUE,
        color: INK,
        fontFamily: "JetBrains Mono",
        padding: "52px 64px 36px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", color: "white", fontSize: 24, letterSpacing: 2 }}>
        <span>{share.span}</span>
        <span>STATEMENT</span>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 14 }}>
        <div style={{ display: "flex", flexDirection: "column", color: "white", fontWeight: 800, lineHeight: 0.95 }}>
          <span style={{ fontSize: 88, letterSpacing: -3 }}>Grit Girl</span>
          <span style={{ fontSize: 40, marginTop: 10, color: YELLOW }}>Weekly statement</span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 28, transform: "rotate(0.6deg)" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            background: PAPER,
            padding: "30px 40px 18px",
            boxShadow: "0 16px 40px rgba(0,0,0,0.28)",
          }}
        >
          <div style={{ display: "flex" }}>
            <Stat label="SESSIONS" value={String(share.sessions)} grow={0.8} />
            <Stat label="MINUTES" value={String(share.minutes)} grow={0.9} />
            <Stat label="DISTANCE" value={share.distance.total} unit={d} grow={1.15} />
            <Stat label="VOLUME" value={share.volume} unit={w} grow={1.15} />
          </div>
          <div style={{ display: "flex", fontSize: 18, color: MUTED, marginTop: 12 }}>
            {mix || "NO SESSIONS RUNG UP"} · RUN {share.distance.running} · WALK {share.distance.walking} {d}
          </div>

          <div style={{ display: "flex", borderTop: `3px dashed ${INK}`, marginTop: 20 }} />
          <div style={{ display: "flex", fontSize: 18, fontWeight: 800, color: MUTED, marginTop: 10, marginBottom: 2 }}>
            <div style={{ display: "flex", width: 86 }}>DAY</div>
            <div style={{ display: "flex", flex: 1 }}>ITEMS</div>
            <div style={{ display: "flex", width: 120, justifyContent: "flex-end" }}>MIN</div>
          </div>
          {share.days.map((day) => (
            <DayRow key={day.date} day={day} max={max} />
          ))}

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, fontWeight: 800, marginTop: 16 }}>
            <span>WEEK TOTAL</span>
            <span>{share.minutes} MIN</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, color: MUTED, marginTop: 6 }}>
            <span>ACTIVE DAYS {share.activeDays}/7</span>
            <span style={{ display: "flex", background: YELLOW, color: INK, fontWeight: 800, padding: "2px 10px" }}>
              STREAK BONUS · {share.streak.current} {share.streak.current === 1 ? "DAY" : "DAYS"}
            </span>
          </div>

          <div style={{ display: "flex", borderTop: `3px dashed ${INK}`, marginTop: 20, marginBottom: 16 }} />
          {hasTop ? (
            <div style={{ display: "flex" }}>
              {share.topLifts.length ? <TopList title="TOP LIFTS" lines={share.topLifts} /> : null}
              {share.topLifts.length && share.topCardio.length ? <div style={{ width: 32 }} /> : null}
              {share.topCardio.length ? <TopList title={cardioHeading(share.topCardio)} lines={share.topCardio} /> : null}
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 22, color: MUTED }}>NOTHING ON THE TAB THIS WEEK. REST COUNTS.</div>
          )}
        </div>
        <TornEdge />
      </div>

      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", justifyContent: "center", color: "white", fontSize: 20, letterSpacing: 3 }}>
        *** PAID IN SWEAT · GRIT GIRL ***
      </div>
    </div>
  );
}

/** The PNG bytes. Rendered fully here, so drawing errors throw instead of truncating a response. */
export async function renderWeekSharePng(share: WeekShare): Promise<ArrayBuffer> {
  const [monoRegular, monoExtraBold] = await loadFonts();
  const image = new ImageResponse(<WeekShareCard share={share} />, {
    ...SHARE_IMAGE_SIZE,
    fonts: [
      { name: "JetBrains Mono", data: monoRegular, weight: 400, style: "normal" },
      { name: "JetBrains Mono", data: monoExtraBold, weight: 800, style: "normal" },
    ],
  });
  return image.arrayBuffer();
}
