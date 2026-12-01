import { useCallback, useEffect, useRef, useState } from "react";
import { homePath, ui, type UIKey } from "@tsukue/config";
import type { DeskItem } from "../../lib/cards";
import DeskApp from "./DeskApp";
import { RAIL_EDGE_SPRINGS, type RailEdgeSpring } from "./useRailRebound";

const SPRINGS = ["soft", "medium", "firm", "free"] as const;
const LABEL_KEYS: Record<RailEdgeSpring, UIKey> = {
  free: "reboundLab.free",
  soft: "reboundLab.soft",
  medium: "reboundLab.medium",
  firm: "reboundLab.firm",
};
const COPY_KEYS: Record<RailEdgeSpring, UIKey> = {
  free: "reboundLab.free.copy",
  soft: "reboundLab.soft.copy",
  medium: "reboundLab.medium.copy",
  firm: "reboundLab.firm.copy",
};

interface ReboundLabProps {
  items: DeskItem[];
  lang: string;
  turnstileSiteKey?: string;
}

export default function ReboundLab({
  items,
  lang,
  turnstileSiteKey,
}: ReboundLabProps) {
  const [selection, setSelection] = useState<RailEdgeSpring>("medium");
  const [reducedMotion, setReducedMotion] = useState(false);
  const root = useRef<HTMLElement>(null);
  const replayFrame = useRef(0);
  const labLang = "zh-Hans";

  const stopReplay = useCallback(() => {
    cancelAnimationFrame(replayFrame.current);
    replayFrame.current = 0;
  }, []);

  const selectSpring = useCallback(
    (next: RailEdgeSpring) => {
      stopReplay();
      const url = new URL(window.location.href);
      url.searchParams.set("spring", next);
      window.history.replaceState(window.history.state, "", url);
      setSelection(next);
    },
    [stopReplay],
  );

  useEffect(() => {
    const syncSelection = () => {
      const value = new URLSearchParams(window.location.search).get("spring");
      // Article entries omit the lab query; retain the selected candidate.
      if (value === null) return;
      stopReplay();
      setSelection(SPRINGS.find((spring) => spring === value) ?? "medium");
    };
    syncSelection();
    window.addEventListener("popstate", syncSelection);
    return () => window.removeEventListener("popstate", syncSelection);
  }, [stopReplay]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => {
      setReducedMotion(media.matches);
      if (media.matches) stopReplay();
    };
    const wheel = (event: WheelEvent) => {
      if (event.isTrusted) stopReplay();
    };
    syncMotion();
    media.addEventListener("change", syncMotion);
    window.addEventListener("wheel", wheel, { capture: true, passive: true });
    window.addEventListener("pointerdown", stopReplay, true);
    window.addEventListener("keydown", stopReplay, true);
    window.addEventListener("blur", stopReplay);
    document.addEventListener("visibilitychange", stopReplay);
    return () => {
      stopReplay();
      media.removeEventListener("change", syncMotion);
      window.removeEventListener("wheel", wheel, true);
      window.removeEventListener("pointerdown", stopReplay, true);
      window.removeEventListener("keydown", stopReplay, true);
      window.removeEventListener("blur", stopReplay);
      document.removeEventListener("visibilitychange", stopReplay);
    };
  }, [stopReplay]);

  const replay = () => {
    stopReplay();
    const rail = root.current?.querySelector<HTMLUListElement>(".desk-rail");
    if (!rail || reducedMotion) return;
    rail.scrollLeft = 0;
    const started = performance.now();
    let previous = 0;
    const step = (now: number) => {
      if (!rail.isConnected) return;
      const elapsed = Math.min(880, now - started);
      const momentum = elapsed >= 400;
      const progress = Math.max(0, (elapsed - 400) / 480);
      const distance = momentum
        ? 400 + 240 * (1 - (1 - progress) * (1 - progress))
        : elapsed;
      // Identical time-based input at every refresh rate: 400px manual travel,
      // then a continuous-velocity inertia tail decelerating to rest at 640px.
      const event = new WheelEvent("wheel", {
        deltaX: previous - distance,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, "momentum", { value: momentum });
      rail.dispatchEvent(event);
      previous = distance;
      replayFrame.current = elapsed < 880 ? requestAnimationFrame(step) : 0;
    };
    replayFrame.current = requestAnimationFrame(step);
  };

  return (
    <main
      ref={root}
      lang={lang}
      className="flex min-h-svh flex-col overflow-x-clip bg-paper-ivory text-ink"
    >
      <section
        lang={labLang}
        className="mx-auto w-full max-w-[96rem] shrink-0 px-4 pb-3 pt-4 sm:px-8 sm:pt-5"
      >
        <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-[0.65rem] uppercase tracking-[0.16em] opacity-65">
              {ui("reboundLab.eyebrow", labLang)}
            </p>
            <h1 className="mt-1 font-serif text-[clamp(1.45rem,4vw,2.15rem)] leading-none">
              {ui("reboundLab.title", labLang)}
            </h1>
            <p className="mt-2 max-w-[46rem] text-sm leading-snug opacity-75">
              {ui("reboundLab.intro", labLang)}
            </p>
          </div>
          <a
            href={homePath(lang)}
            className="inline-flex min-h-11 shrink-0 items-center text-sm underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            {ui("lightingLab.home", labLang)}
          </a>
        </div>
        <div
          role="group"
          aria-label={ui("reboundLab.selected", labLang)}
          className="mt-3 flex flex-wrap items-center gap-2"
        >
          {SPRINGS.map((spring) => (
            <button
              key={spring}
              type="button"
              data-edge-spring={spring}
              aria-pressed={selection === spring}
              onClick={() => selectSpring(spring)}
              className={`min-h-11 border px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selection === spring
                  ? "border-ink bg-ink text-paper-ivory"
                  : "border-line hover:border-ink"
              }`}
            >
              {ui(LABEL_KEYS[spring], labLang)}
              <span className="ml-2 font-code text-xs opacity-70">
                k = {RAIL_EDGE_SPRINGS[spring]} s⁻²
              </span>
            </button>
          ))}
          <button
            type="button"
            data-rebound-replay
            onClick={replay}
            disabled={reducedMotion}
            className="min-h-11 border border-ink px-4 py-2 text-sm underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:ml-auto"
          >
            {ui("reboundLab.replay", labLang)}
          </button>
        </div>
        <p
          className="mt-2 min-h-[4.5rem] text-sm leading-relaxed"
          aria-live="polite"
        >
          {ui(COPY_KEYS[selection], labLang)}
        </p>
        <p className="text-xs leading-relaxed opacity-70">
          {ui(
            reducedMotion
              ? "reboundLab.reducedMotion"
              : "reboundLab.replayHint",
            labLang,
          )}
        </p>
      </section>
      <div className="flex min-h-[38rem] flex-1 [&_.desk-app]:!min-h-0 [&_.desk-app]:flex-1">
        <DeskApp
          items={items}
          lang={lang}
          turnstileSiteKey={turnstileSiteKey}
          edgeSpring={selection}
          deskPath="/design-lab/rebound/"
        />
      </div>
    </main>
  );
}
