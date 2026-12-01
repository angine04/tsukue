import { useCallback, useEffect, useState } from "react";
import { homePath, ui, type UIKey } from "@tsukue/config";
import DeskApp from "./DeskApp";
import { mountDeskLighting } from "./lighting/shader";
import {
  mountCandidateLighting,
  type LightingCandidate,
} from "./lighting/candidates";
import type { DeskItem } from "../../lib/cards";

const LIGHTS = ["original", "window", "afternoon", "lamp"] as const;
type LightSelection = (typeof LIGHTS)[number];

const LABEL_KEYS: Record<LightSelection, UIKey> = {
  original: "lightingLab.original",
  window: "lightingLab.window",
  afternoon: "lightingLab.afternoon",
  lamp: "lightingLab.lamp",
};
const COPY_KEYS: Record<LightSelection, UIKey> = {
  original: "lightingLab.original.copy",
  window: "lightingLab.window.copy",
  afternoon: "lightingLab.afternoon.copy",
  lamp: "lightingLab.lamp.copy",
};

function readSelection(): LightSelection {
  if (typeof window === "undefined") return "window";
  const value = new URLSearchParams(window.location.search).get("light");
  return LIGHTS.includes(value as LightSelection)
    ? (value as LightSelection)
    : "window";
}

interface LightingLabProps {
  items: DeskItem[];
  lang: string;
  turnstileSiteKey?: string;
}

export default function LightingLab({
  items,
  lang,
  turnstileSiteKey,
}: LightingLabProps) {
  const [selection, setSelection] = useState<LightSelection>("window");
  const [compareSelection, setCompareSelection] =
    useState<LightingCandidate>("window");
  const [cssFallback, setCssFallback] = useState(false);
  const labLang = "zh-Hans";

  const selectLight = useCallback((next: LightSelection) => {
    const url = new URL(window.location.href);
    url.searchParams.set("light", next);
    window.history.replaceState(window.history.state, "", url);
    setSelection(next);
    if (next !== "original") setCompareSelection(next);
  }, []);

  useEffect(() => {
    const syncSelection = () => {
      // Article history entries omit the lab query; retain the chosen light.
      if (!new URLSearchParams(window.location.search).has("light")) return;
      const next = readSelection();
      setSelection(next);
      if (next !== "original") setCompareSelection(next);
    };
    syncSelection();
    window.addEventListener("popstate", syncSelection);
    return () => window.removeEventListener("popstate", syncSelection);
  }, []);

  useEffect(() => {
    const desk = document.querySelector<HTMLElement>(".desk-app");
    if (!desk) return;
    const updateFallback = () =>
      setCssFallback(desk.dataset.deskRenderer !== "shader");
    updateFallback();
    const observer = new MutationObserver(updateFallback);
    observer.observe(desk, {
      attributes: true,
      attributeFilter: ["data-desk-renderer"],
    });
    return () => observer.disconnect();
  }, []);
  const lightingRenderer = useCallback(
    (
      canvas: HTMLCanvasElement,
      stage: HTMLElement,
      geometry: Parameters<typeof mountDeskLighting>[2],
    ) =>
      selection === "original"
        ? mountDeskLighting(canvas, stage, geometry)
        : mountCandidateLighting(canvas, stage, geometry, selection),
    [selection],
  );

  const toggleOriginal = () => {
    if (selection === "original") {
      selectLight(compareSelection);
      return;
    }
    selectLight("original");
  };

  return (
    <main
      lang={lang}
      className="flex min-h-svh flex-col overflow-x-clip bg-paper-ivory text-ink"
    >
      <section
        lang={labLang}
        className="mx-auto w-full max-w-[96rem] shrink-0 px-4 pb-3 pt-4 sm:px-8 sm:pt-5"
      >
        <div className="flex flex-col gap-3 border-b border-[color-mix(in_srgb,var(--color-ink)_22%,transparent)] pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-[0.65rem] uppercase tracking-[0.16em] opacity-65">
              {ui("lightingLab.eyebrow", labLang)}
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="font-serif text-[clamp(1.45rem,4vw,2.15rem)] leading-none">
                {ui("lightingLab.title", labLang)}
              </h1>
              <p className="max-w-[38rem] text-sm leading-snug opacity-75">
                {ui("lightingLab.intro", labLang)}
              </p>
            </div>
          </div>
          <a
            className="inline-flex min-h-11 shrink-0 items-center text-sm underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
            href={homePath(lang)}
          >
            {ui("lightingLab.home", labLang)}
          </a>
        </div>
        <div
          className="mt-3 flex flex-wrap items-center gap-2"
          role="group"
          aria-label={ui("lightingLab.selected", labLang)}
        >
          {LIGHTS.map((light) => {
            const active = selection === light;
            return (
              <button
                key={light}
                type="button"
                aria-pressed={active}
                onClick={() => selectLight(light)}
                className={`min-h-11 min-w-[5.5rem] border px-3 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  active
                    ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper-ivory)]"
                    : "border-[color-mix(in_srgb,var(--color-ink)_28%,transparent)] bg-transparent hover:bg-[color-mix(in_srgb,var(--color-paper-ivory)_70%,var(--color-ink)_8%)]"
                }`}
              >
                {ui(LABEL_KEYS[light], labLang)}
              </button>
            );
          })}
          <button
            type="button"
            onClick={toggleOriginal}
            aria-pressed={selection === "original"}
            className="ml-auto min-h-11 border border-[color-mix(in_srgb,var(--color-ink)_32%,transparent)] px-3 py-2 text-sm underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {ui(
              selection === "original"
                ? "lightingLab.returnToCandidate"
                : "lightingLab.compareOriginal",
              labLang,
            )}
          </button>
        </div>
        <p
          className="mt-2 flex min-h-[4.5rem] items-start gap-2 text-xs leading-relaxed opacity-75"
          aria-live="polite"
        >
          <span>
            <span className="font-semibold">
              {ui(LABEL_KEYS[selection], labLang)}
            </span>
            {" — "}
            {ui(COPY_KEYS[selection], labLang)}
          </span>
          {cssFallback && (
            <span className="shrink-0 border border-current/30 px-1.5 py-0.5 text-[0.65rem] leading-tight">
              {ui("lightingLab.cssFallback", labLang)}
            </span>
          )}
        </p>
      </section>
      <div className="flex min-h-[38rem] flex-1 [&_.desk-app]:!min-h-0 [&_.desk-app]:flex-1">
        <DeskApp
          items={items}
          lang={lang}
          turnstileSiteKey={turnstileSiteKey}
          lightingRenderer={lightingRenderer}
          deskPath="/design-lab/lighting/"
        />
      </div>
    </main>
  );
}
