import { useCallback, useEffect, useMemo, useRef } from "react";
import { useI18n } from "../../hooks/useI18n";
import {
  DESK_DISTANCE_RECORD_KEY,
  offDeskDistance,
  parseDeskDistanceRecord,
} from "../../lib/desk-distance";
import type { DeskLightGeometry } from "./lighting/geometry";

export default function useDeskDistanceRecord(lang: string) {
  const { tFormat } = useI18n(lang);
  const formatter = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const best = useRef(0);
  const peak = useRef(0);
  const active = useRef(false);
  const hideTimer = useRef(0);
  const displayed = useRef({ current: -1, best: -1 });

  const paint = useCallback(
    (distance: number, record: number) => {
      const feedback = feedbackRef.current;
      if (!feedback) return;
      if (feedback.hidden) feedback.hidden = false;
      const previous = displayed.current;
      if (previous.current === distance && previous.best === record) return;
      previous.current = distance;
      previous.best = record;
      feedback.dataset.deskDistanceCurrent = String(distance);
      feedback.dataset.deskDistanceRecord = String(record);
      feedback.textContent = tFormat("desk.distanceRecord", {
        current: formatter.format(distance),
        best: formatter.format(record),
      });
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
        save();
        peak.current = 0;
        if (active.current) {
          active.current = false;
          paint(throwPeak, best.current);
          hideTimer.current = window.setTimeout(() => {
            if (feedbackRef.current) feedbackRef.current.hidden = true;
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
      const distance = offDeskDistance(geometry);
      if (distance === 0 && !active.current) return;
      if (!active.current) {
        clearTimeout(hideTimer.current);
        active.current = true;
      }
      // Update only the tiny readout, not React or storage, during the throw.
      peak.current = Math.max(peak.current, distance);
      paint(peak.current, Math.max(best.current, peak.current));
    },
    [paint, save],
  );

  return { feedbackRef, observe };
}
