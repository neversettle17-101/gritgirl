"use client";

import { useEffect, useRef, useState } from "react";
import { inputClass, labelClass } from "@/components/ui";
import { SHARE_CAPTION_MAX, withCaption } from "@/lib/domain/week-share";

/**
 * SHARE on the Week statement: tap once to print the week as a share image
 * (drawn on demand by /api/share/week for the signed-in user only, never
 * stored), then send it through the phone's share sheet, download it, or copy
 * a text summary.
 *
 * Two taps on purpose: iPhone Safari only opens the share sheet straight from
 * a tap, and the image has to be fetched first, so the second tap shares a
 * file that is already in hand.
 */

type Ready = { file: File; url: string; summary: string; canShareFile: boolean; canShare: boolean };
type State = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | ({ kind: "ready" } & Ready);

const outlineButton =
  "flex h-11 flex-1 items-center justify-center border-2 border-ink bg-white px-3 text-xs font-extrabold tracking-[0.06em] text-ink focus-visible:ring-2 focus-visible:ring-blue";
const inkButton =
  "flex h-11 flex-1 items-center justify-center bg-ink px-3 text-xs font-extrabold tracking-[0.06em] text-white focus-visible:ring-2 focus-visible:ring-yellow";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers / insecure contexts: the selection-copy fallback.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

export function ShareWeek({ start, span }: { start: string; span: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [caption, setCaption] = useState("");
  const [status, setStatus] = useState("");
  const urlRef = useRef<string | null>(null);

  // Free the preview's object URL when leaving.
  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  async function prepare() {
    setState({ kind: "loading" });
    setStatus("");
    try {
      const q = `date=${encodeURIComponent(start)}`;
      const [img, txt] = await Promise.all([
        fetch(`/api/share/week?${q}`, { cache: "no-store" }),
        fetch(`/api/share/week?${q}&format=text`, { cache: "no-store" }),
      ]);
      if (!img.ok || !txt.ok) throw new Error(String(img.ok ? txt.status : img.status));
      const [blob, body] = await Promise.all([img.blob(), txt.json() as Promise<{ text: string; filename: string }>]);
      const file = new File([blob], body.filename, { type: "image/png" });
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      const canShare = typeof navigator.share === "function";
      let canShareFile = false;
      try {
        canShareFile = canShare && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
      } catch {
        canShareFile = false;
      }
      setState({ kind: "ready", file, url, summary: body.text, canShare, canShareFile });
    } catch (e) {
      const signedOut = e instanceof Error && e.message === "401";
      setState({
        kind: "error",
        message: signedOut ? "Signed out. Sign in again to share." : "Couldn't print the share image. Try again.",
      });
    }
  }

  function close() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setState({ kind: "idle" });
    setStatus("");
  }

  async function send(r: Ready) {
    const text = caption.trim() || undefined;
    try {
      if (r.canShareFile) {
        await navigator.share({ files: [r.file], title: `Grit Girl · ${span}`, text });
      } else {
        await navigator.share({ title: `Grit Girl · ${span}`, text: withCaption(r.summary, caption) });
      }
      setStatus("Sent to the share sheet.");
    } catch (e) {
      // Closing the share sheet is not an error.
      if (e instanceof DOMException && e.name === "AbortError") return;
      setStatus("Sharing didn't work here. Download the image or copy the summary instead.");
    }
  }

  async function copy(r: Ready) {
    const ok = await copyText(withCaption(r.summary, caption));
    setStatus(ok ? "Summary copied." : "Couldn't copy. Download the image instead.");
  }

  return (
    <section aria-label="Share this week" className="mt-7">
      {state.kind !== "ready" ? (
        <>
          <button
            type="button"
            onClick={prepare}
            disabled={state.kind === "loading"}
            className="flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[14px] bg-ink text-[15px] font-extrabold tracking-[0.04em] text-white disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-yellow"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M12 15V3m0 0L7 8m5-5 5 5M5 12v8h14v-8"
                fill="none"
                stroke="#fff"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {state.kind === "loading" ? "PRINTING…" : "SHARE THIS WEEK"}
          </button>
          {state.kind === "error" ? (
            <p role="alert" className="mt-2 text-center text-xs font-extrabold text-yellow">
              {state.message}
            </p>
          ) : null}
        </>
      ) : (
        <div className="bg-paper px-4 py-4 text-ink shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold tracking-[0.06em]">SHARE COPY · {span}</h2>
            <button type="button" onClick={close} className="h-9 px-2 text-xs font-extrabold text-muted" aria-label="Close sharing">
              CLOSE ✕
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local blob preview, not an optimisable asset */}
          <img
            src={state.url}
            alt={`Share image: weekly statement, ${span}`}
            width={1080}
            height={1350}
            data-testid="share-preview"
            className="mx-auto mt-2 h-auto max-h-[55vh] w-auto border border-[#DDD]"
          />
          <label className="mt-3 block">
            <span className={labelClass}>CAPTION (OPTIONAL)</span>
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={SHARE_CAPTION_MAX}
              placeholder="Another week on the books."
              className={`${inputClass} mt-1 text-sm`}
            />
          </label>
          <div className="mt-3 flex gap-2">
            {state.canShare ? (
              <button type="button" onClick={() => send(state)} className={inkButton}>
                {state.canShareFile ? "SEND IMAGE" : "SEND SUMMARY"}
              </button>
            ) : null}
            <a href={state.url} download={state.file.name} className={state.canShare ? outlineButton : inkButton}>
              DOWNLOAD PNG
            </a>
          </div>
          <button type="button" onClick={() => copy(state)} className={`${outlineButton} mt-2 w-full`}>
            COPY SUMMARY
          </button>
          <p className="mt-2 text-[11px] text-muted">
            Made just now for you. Nothing is posted or saved until you send it. Notes and cycle details are never included.
          </p>
          <p role="status" aria-live="polite" className="mt-1 min-h-4 text-[11px] font-extrabold">
            {status}
          </p>
        </div>
      )}
    </section>
  );
}
