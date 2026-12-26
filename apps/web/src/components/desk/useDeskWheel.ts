import { useEffect, type RefObject } from "react";
import type useRailRebound from "./useRailRebound";

const STEP_MS = 120;
const LINE_PX = 16;

/** WheelEvent has no reliable device identifier. Keep fine pixels direct, but
 * spread coarse vertical steps over a few frames without snapping to cards. */
export default function useDeskWheel(
  railRef: RefObject<HTMLUListElement | null>,
  rebound: ReturnType<typeof useRailRebound>,
  takeControl: () => void,
  onScroll: () => void,
) {
  useEffect(() => {
    const rail = railRef.current;
    const surface = rail?.parentElement;
    if (!rail || !surface) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let target = rail.scrollLeft;
    let written = target;
    let lastFrame = 0;
    let remaining = 0;
    let animation = 0;

    const write = (position: number) => {
      rail.scrollLeft = position;
      written = rail.scrollLeft;
      onScroll();
    };
    const step = (now: number) => {
      // New packets extend the destination, not the start time. Restarting
      // an ease on every event would stall under high-frequency input.
      const elapsed = Math.max(0, now - lastFrame);
      lastFrame = now;
      const t = Math.min(1, elapsed / remaining);
      write(target + (written - target) * (1 - t) ** 3);
      remaining -= elapsed;
      animation = remaining > 0 ? requestAnimationFrame(step) : 0;
    };
    const stop = () => {
      if (animation) cancelAnimationFrame(animation);
      animation = 0;
      target = written = rail.scrollLeft;
    };
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      // Read the mode first: Firefox can expose different units otherwise.
      const mode = event.deltaMode;
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const pixels = mode === WheelEvent.DOM_DELTA_PIXEL;
      const scale = pixels
        ? 1
        : mode === WheelEvent.DOM_DELTA_LINE
          ? LINE_PX
          : rail.clientWidth;
      let delta = (horizontal ? event.deltaX : event.deltaY) * scale;
      if (!delta) {
        rebound.input(event);
        return;
      }
      // A non-cancellable horizontal event already scrolls this native rail.
      if (horizontal && !event.cancelable) return;
      const smooth =
        !reduced.matches && (!pixels || (!horizontal && Math.abs(delta) >= 48));
      if (rail.dataset.input !== "wheel" || written !== rail.scrollLeft) {
        stop();
        rebound.cancel();
      } else if (animation && (target - written) * delta < 0) {
        stop();
      }
      takeControl();
      if (rail.dataset.input !== "wheel") rail.dataset.input = "wheel";
      // The spring owns overflow; the wheel animation owns only native travel.
      rebound.input(event);
      delta = rebound.consume(delta);
      const end = Math.max(0, rail.scrollWidth - rail.clientWidth);
      target = Math.max(0, Math.min(end, target));
      const requested = target + delta;
      const next = Math.max(0, Math.min(end, requested));
      if (event.cancelable && (event.deltaX !== 0 || next !== target))
        event.preventDefault();
      if (requested !== next) {
        // A page is a navigation unit, not a viewport-wide physical fling.
        // Count its overflow as the same fraction of a wheel notch.
        const overflow = next - requested;
        rebound.push(
          mode === WheelEvent.DOM_DELTA_PAGE
            ? (overflow / scale) * 120
            : overflow,
        );
      }
      if (next === target) return;
      // Keep the unrounded destination across packets, including subpixels.
      target = next;
      // A single packet can cross several cards and the edge at once.
      // Keep normal trackpad travel direct, but show the intervening cards.
      const jump = Math.abs(target - written) > rail.clientWidth / 3;
      if (!smooth && (!jump || reduced.matches)) {
        if (animation) cancelAnimationFrame(animation);
        animation = 0;
        write(target);
        return;
      }
      remaining = jump ? 220 : STEP_MS;
      if (!animation) {
        lastFrame = performance.now();
        animation = requestAnimationFrame(step);
      }
    };

    // The scrollport itself can leave the pointer during an off-desk throw.
    surface.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("pointerdown", stop, true);
    window.addEventListener("keydown", stop, true);
    window.addEventListener("resize", stop);
    window.addEventListener("popstate", stop);
    return () => {
      stop();
      surface.removeEventListener("wheel", wheel);
      window.removeEventListener("pointerdown", stop, true);
      window.removeEventListener("keydown", stop, true);
      window.removeEventListener("resize", stop);
      window.removeEventListener("popstate", stop);
    };
  }, [railRef, rebound, takeControl, onScroll]);
}
