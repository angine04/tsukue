import { cancelFrame, frame } from "framer-motion";
import { useLayoutEffect, useState, type RefObject } from "react";
import { WheelGestures } from "wheel-gestures";
import type { DeskCardPoseBinding } from "./DeskCard";

const NAVIGATION_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  " ",
  "Enter",
  "Escape",
  "Tab",
]);
const BLOCKED_EVENTS = [
  "pointerdown",
  "pointermove",
  "pointerup",
  "click",
  "dblclick",
  "contextmenu",
  "touchstart",
  "touchmove",
] as const;

interface EntranceOptions {
  enabled: boolean;
  railRef: RefObject<HTMLUListElement | null>;
  slotsRef: RefObject<(HTMLElement | null)[]>;
  posesRef: RefObject<(DeskCardPoseBinding | null)[]>;
  onGeometry: () => void;
}

type EntrancePhase = "pending" | "playing" | "complete";

/** One load, not a route transition. Input is discarded until the paper lands. */
export default function useDeskEntrance({
  enabled,
  railRef,
  slotsRef,
  posesRef,
  onGeometry,
}: EntranceOptions) {
  const [phase, setPhase] = useState<EntrancePhase>(
    enabled ? "pending" : "complete",
  );

  useLayoutEffect(() => {
    if (!enabled) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) {
      setPhase("complete");
      return;
    }

    // Client-only: the no-JS and failed-hydration article links remain usable.
    // Inert also prevents pointer focus from starting a competing navigation.
    const body = document.body;
    const previousInert = body.inert;
    body.inert = true;
    const stops: (() => void)[] = [];
    const wrap = railRef.current?.parentElement;
    wrap?.setAttribute("data-desk-entry-ready", "");
    let started = false;
    let disposed = false;
    let finished = false;
    let timer = 0;
    let deadline = 0;
    let wheelActive = false;
    let trackingWheel = true;
    const gestures = WheelGestures({ preventWheelAction: false });
    const offWheel = gestures.on("wheel", (state) => {
      wheelActive = !state.isEnding;
      if (finished && state.isEnding) detachWheel();
    });
    function detachWheel() {
      if (!trackingWheel) return;
      trackingWheel = false;
      offWheel();
      window.removeEventListener("wheel", blockWheel, true);
    }
    function discard(event: Event) {
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();
    }
    function blockWheel(event: WheelEvent) {
      // Browser zoom is not a desk interaction.
      if (event.ctrlKey) return;
      gestures.feedWheel(event);
      // Drain a gesture begun during the lock, including its momentum tail.
      // Otherwise it appears to be queued and suddenly scrolls after landing.
      if (!finished || trackingWheel) discard(event);
    }
    function blockKey(event: KeyboardEvent) {
      if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        NAVIGATION_KEYS.has(event.key)
      )
        discard(event);
    }
    const publish = () => {
      if (!disposed) onGeometry();
    };
    const onFrame = () => frame.postRender(publish);
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(deadline);
      detach();
      cancelFrame(publish);
      for (const stop of stops) stop();
      stops.length = 0;
      body.inert = previousInert;
      if (!wheelActive) detachWheel();
      if (!disposed) {
        publish();
        setPhase("complete");
      }
    };
    const reduce = () => {
      if (media.matches) finish();
    };
    const resize = () => {
      // Mobile viewport setup can resize before the first flight is scheduled.
      if (started) finish();
    };
    const hidden = () => {
      if (document.hidden) {
        if (started) finish();
        else clearTimeout(timer);
      } else {
        schedule();
      }
    };
    function detach() {
      for (const type of BLOCKED_EVENTS)
        window.removeEventListener(type, discard, true);
      window.removeEventListener("keydown", blockKey, true);
      window.removeEventListener("resize", resize);
      window.removeEventListener("popstate", finish);
      document.removeEventListener("visibilitychange", hidden);
      media.removeEventListener("change", reduce);
    }
    const start = () => {
      if (finished || disposed) return;
      const rail = railRef.current;
      if (media.matches) {
        finish();
        return;
      }
      if (document.hidden) return;
      if (!rail) {
        finish();
        return;
      }
      const bounds = rail.getBoundingClientRect();
      const right = Math.min(innerWidth, bounds.right);
      // Input is locked, so only paper already in the viewport needs a throw.
      // Read all boxes before writing any flight poses.
      const cards = slotsRef.current.flatMap((slot, index) => {
        const pose = posesRef.current[index];
        const box = slot?.querySelector(".desk-card")?.getBoundingClientRect();
        return pose && box && box.right > bounds.left && box.left < right
          ? [{ pose, offset: right - box.left + box.width }]
          : [];
      });
      if (!cards.length) {
        finish();
        return;
      }
      started = true;
      // Bound a stalled animation, not the time spent downloading the island.
      deadline = window.setTimeout(finish, 1400);
      let remaining = cards.length;
      const landed = () => {
        remaining -= 1;
        if (remaining === 0) finish();
      };
      for (let index = 0; index < cards.length; index += 1) {
        const card = cards[index];
        stops.push(
          card.pose.enter(card.offset, index * 0.065, onFrame, landed),
        );
      }
      publish();
      setPhase("playing");
    };
    function schedule() {
      if (finished || disposed || started || document.hidden) return;
      clearTimeout(timer);
      // Fonts get a bounded head start; a slow font must not skip the flight.
      timer = window.setTimeout(
        start,
        document.fonts.status === "loaded" ? 140 : 540,
      );
    }

    for (const type of BLOCKED_EVENTS)
      window.addEventListener(type, discard, { capture: true, passive: false });
    window.addEventListener("wheel", blockWheel, {
      capture: true,
      passive: false,
    });
    window.addEventListener("keydown", blockKey, true);
    window.addEventListener("resize", resize);
    window.addEventListener("popstate", finish);
    document.addEventListener("visibilitychange", hidden);
    media.addEventListener("change", reduce);
    schedule();
    void document.fonts.ready.then(schedule);
    return () => {
      disposed = true;
      finish();
      cancelFrame(publish);
      detach();
      detachWheel();
      wrap?.removeAttribute("data-desk-entry-ready");
    };
  }, [enabled, railRef, slotsRef, posesRef, onGeometry]);

  return phase;
}
