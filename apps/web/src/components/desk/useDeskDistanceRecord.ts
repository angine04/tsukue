import { useCallback, useEffect, useRef, useState } from "react";
import {
  DESK_DISTANCE_RECORD_KEY,
  offDeskDistance,
  parseDeskDistanceRecord,
} from "../../lib/desk-distance";
import type { DeskLightGeometry } from "./lighting/geometry";

export default function useDeskDistanceRecord() {
  const [record, setRecord] = useState(0);
  const best = useRef(0);
  const peak = useRef(0);

  const save = useCallback(() => {
    let next = peak.current;
    peak.current = 0;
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
    setRecord(next);
  }, []);

  useEffect(() => {
    try {
      best.current = parseDeskDistanceRecord(
        window.localStorage.getItem(DESK_DISTANCE_RECORD_KEY),
      );
      setRecord(best.current);
    } catch {
      // Storage is optional; never disable the desk when it is unavailable.
    }
    const onVisibility = () => {
      if (document.hidden) save();
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [save]);

  const observe = useCallback(
    (geometry: DeskLightGeometry, rail: HTMLUListElement, blocked: boolean) => {
      const edge =
        Number.parseFloat(rail.style.getPropertyValue("--rail-edge-x")) || 0;
      if (edge === 0) {
        save();
        return;
      }
      if (
        blocked ||
        rail.getAttribute("aria-busy") === "true" ||
        rail.parentElement?.dataset.deskEntry !== "complete"
      )
        return;
      // The lighting pass already sampled actual transforms, including rotation.
      // Keep the peak in a ref; render and write storage only after the return.
      peak.current = Math.max(peak.current, offDeskDistance(geometry));
    },
    [save],
  );

  return { record, observe };
}
