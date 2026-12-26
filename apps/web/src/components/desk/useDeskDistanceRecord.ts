import { useCallback, useEffect, useMemo, useRef } from "react";
import { useI18n } from "../../hooks/useI18n";
import {
  DESK_DISTANCE_RECORD_KEY,
  offDeskDistance,
  parseDeskDistanceRecord,
} from "../../lib/desk-distance";
import type { DeskLightGeometry } from "./lighting/geometry";

// Qualify on fresh input as well as actual clearance. A rail already far
// offscreen shouldn't award another stamp for a gentle nudge.
const FIRST_HIT = { effort: 900, clearance: 600 };
const COMBO_HIT = { effort: 1200, clearance: 800 };

export default function useDeskDistanceRecord(lang: string) {
  const { tFormat } = useI18n(lang);
  const formatter = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLElement>(null);
  const bestRef = useRef<HTMLSpanElement>(null);
  const comboRef = useRef<HTMLSpanElement>(null);
  const announcementRef = useRef<HTMLSpanElement>(null);
  const combo = useRef(0);
  const pendingHit = useRef<typeof FIRST_HIT | null>(null);
  const onOutwardGesture = useCallback((effort: number) => {
    const gate = combo.current ? COMBO_HIT : FIRST_HIT;
    if (effort < gate.effort) return false;
    pendingHit.current = gate;
    return true;
  }, []);
  const best = useRef(0);
  const peak = useRef(0);
  const active = useRef(false);
  const hideTimer = useRef(0);
  const displayed = useRef({ current: -1, best: -1 });

  const hit = useCallback(() => {
    const feedback = feedbackRef.current!;
    const label = comboRef.current!;
    clearTimeout(hideTimer.current);
    feedback.hidden = false;
    delete feedback.dataset.settled;
    combo.current += 1;
    label.hidden = combo.current < 2;
    if (!label.hidden)
      label.firstElementChild!.textContent = `${combo.current}×`;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Slip the paper into view once. Subsequent hits stamp only the ink.
      const stamp = !label.hidden;
      const target = stamp ? label : feedback.firstElementChild!;
      target.animate(
        [
          {
            transform: stamp
              ? "scale(1.42) rotate(6deg)"
              : "translateY(14px) rotate(3deg)",
            opacity: 0,
          },
          { transform: "none", opacity: 1 },
        ],
        { duration: stamp ? 190 : 220, easing: "ease-out", composite: "add" },
      );
    }
  }, []);

  const paint = useCallback(
    (distance: number, record: number) => {
      const feedback = feedbackRef.current!;
      const previous = displayed.current;
      if (previous.current !== distance) {
        previous.current = distance;
        feedback.dataset.deskDistanceCurrent = String(distance);
        scoreRef.current!.textContent = formatter.format(distance);
      }
      if (previous.best !== record) {
        previous.best = record;
        feedback.dataset.deskDistanceRecord = String(record);
        bestRef.current!.textContent = tFormat("desk.best", {
          best: formatter.format(record),
        });
      }
    },
    [formatter, tFormat],
  );

  const save = useCallback(() => {
    let next = peak.current;
    if (next <= best.current) return;
    try {
      const storage = window.localStorage;
      // Do not overwrite a larger record another tab saved during the gesture.
      next = Math.max(
        next,
        parseDeskDistanceRecord(storage.getItem(DESK_DISTANCE_RECORD_KEY)),
      );
      storage.setItem(DESK_DISTANCE_RECORD_KEY, String(next));
    } catch {
      // Private/storage-blocked sessions keep a usable in-memory record.
    }
    best.current = next;
  }, []);

  useEffect(() => {
    try {
      best.current = parseDeskDistanceRecord(
        window.localStorage.getItem(DESK_DISTANCE_RECORD_KEY),
      );
    } catch {
      // Storage is optional; never disable the desk when it is unavailable.
    }
    const onVisibility = () => {
      if (document.hidden) save();
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(hideTimer.current);
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [save]);

  const observe = useCallback(
    (geometry: DeskLightGeometry, rail: HTMLUListElement, blocked: boolean) => {
      const edge =
        Number.parseFloat(rail.style.getPropertyValue("--rail-edge-x")) || 0;
      if (edge === 0) {
        const throwPeak = peak.current;
        pendingHit.current = null;
        save();
        peak.current = 0;
        if (active.current) {
          active.current = false;
          paint(throwPeak, best.current);
          const feedback = feedbackRef.current!;
          feedback.dataset.returning = "";
          feedback.dataset.settled = "";
          // Announce only the final result, never the frame-by-frame score.
          announcementRef.current!.textContent =
            tFormat("desk.distanceRecord", {
              current: formatter.format(throwPeak),
              best: formatter.format(best.current),
            }) + (combo.current > 1 ? ` ${comboRef.current!.textContent}` : "");
          hideTimer.current = window.setTimeout(() => {
            feedback.hidden = true;
            combo.current = 0;
            if (announcementRef.current)
              announcementRef.current.textContent = "";
          }, 3000);
        }
        return;
      }
      if (
        blocked ||
        rail.getAttribute("aria-busy") === "true" ||
        rail.parentElement?.dataset.deskEntry !== "complete"
      )
        return;
      if (!active.current && !pendingHit.current) return;
      const distance = offDeskDistance(geometry);
      if (!distance) {
        if (
          active.current &&
          !feedbackRef.current!.hasAttribute("data-returning")
        )
          feedbackRef.current!.dataset.returning = "";
        return;
      }
      if (pendingHit.current && distance >= pendingHit.current.clearance) {
        active.current = true;
        pendingHit.current = null;
        delete feedbackRef.current!.dataset.returning;
        hit();
      }
      if (!active.current) return;
      // Update only the score text, not React or storage, during the throw.
      peak.current = Math.max(peak.current, distance);
      paint(peak.current, Math.max(best.current, peak.current));
    },
    [formatter, hit, paint, save, tFormat],
  );

  return {
    feedbackRef,
    scoreRef,
    bestRef,
    comboRef,
    announcementRef,
    observe,
    onOutwardGesture,
  };
}
