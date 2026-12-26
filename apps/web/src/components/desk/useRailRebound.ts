import { cancelFrame, frame } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import { WheelGestures } from "wheel-gestures";

export const RAIL_EDGE_SPRINGS = {
  free: 0,
  soft: 16,
  medium: 64,
  firm: 196,
} as const;
export type RailEdgeSpring = keyof typeof RAIL_EDGE_SPRINGS;

interface ReboundOptions {
  railRef: RefObject<HTMLUListElement | null>;
  onGeometry: () => void;
  onOutwardGesture: () => void;
  spring?: RailEdgeSpring;
}

// Only recent, outward travel past the edge counts. Slow notches lose their
// influence between events, while a fast throw can overcome the resistance.
const EFFORT_DECAY_MS = 85;
const THROW_THRESHOLD_PX = 720;
const FREE_THROW_PX = THROW_THRESHOLD_PX + 240;
const SOFT_GAIN = 0.12;

function edgeTravel(effort: number) {
  if (effort <= THROW_THRESHOLD_PX) return effort * SOFT_GAIN;
  if (effort >= FREE_THROW_PX)
    return (
      effort - ((1 - SOFT_GAIN) * (THROW_THRESHOLD_PX + FREE_THROW_PX)) / 2
    );

  // Integral of a smoothstep gain from SOFT_GAIN to 1. Taking differences
  // makes a coalesced event travel as far as its constituent packets.
  const span = FREE_THROW_PX - THROW_THRESHOLD_PX;
  const t = (effort - THROW_THRESHOLD_PX) / span;
  return effort * SOFT_GAIN + (1 - SOFT_GAIN) * span * t ** 3 * (1 - t / 2);
}

/** Native scrolling owns the content; only overflow translates the scrollport. */
export default function useRailRebound({
  railRef,
  onGeometry,
  onOutwardGesture,
  spring = "medium",
}: ReboundOptions) {
  const rate = Math.sqrt(RAIL_EDGE_SPRINGS[spring]);
  const offset = useRef(0);
  const renderedOffset = useRef(0);
  const reduced = useRef(false);
  const running = useRef(false);
  const released = useRef(false);
  const freshGesture = useRef(false);
  const release = useRef({ at: 0, position: 0, duration: 0 });
  const physics = useRef({ at: 0, velocity: 0 });
  const outward = useRef({ at: 0, effort: 0 });
  const feed = useRef<ReturnType<typeof WheelGestures>["feedWheel"] | null>(
    null,
  );
  const publish = onGeometry;
  const render = useCallback(() => {
    const rail = railRef.current;
    if (!rail || renderedOffset.current === offset.current) return;
    renderedOffset.current = offset.current;
    rail.style.setProperty("--rail-edge-x", `${offset.current}px`);
    frame.postRender(publish);
  }, [railRef, publish]);
  const write = useCallback(
    (value: number) => {
      if (value === offset.current) return;
      offset.current = value;
      frame.render(render);
    },
    [render],
  );
  const flush = useCallback(() => {
    cancelFrame(render);
    render();
  }, [render]);
  const advance = useCallback(
    (now: number) => {
      if (!rate || !running.current) return;
      const state = physics.current;
      const elapsed = (now - state.at) / 1000;
      if (elapsed <= 0) return;
      const position = offset.current;
      // Exact critically damped evolution: x'' = -k*x - 2*sqrt(k)*x'.
      // Input adds displacement immediately; this velocity is the spring's
      // continuous contribution, not a second estimate of native inertia.
      const blend = state.velocity + rate * position;
      const decay = Math.exp(-rate * elapsed);
      const next = (position + blend * elapsed) * decay;
      const velocity = (state.velocity - rate * blend * elapsed) * decay;
      const done =
        next * position <= 0 ||
        (Math.abs(next) < 0.02 && Math.abs(velocity) < 0.1);
      state.at = now;
      state.velocity = done ? 0 : velocity;
      if (done) outward.current.effort = 0;
      write(done ? 0 : next);
    },
    [rate, write],
  );
  const recoil = useCallback(
    function recoilFrame() {
      if (rate) {
        advance(performance.now());
        if (offset.current !== 0) return;
      } else {
        const state = release.current;
        const progress = Math.min(
          1,
          (performance.now() - state.at) / 1000 / state.duration,
        );
        const remaining = 1 - progress;
        write(
          progress === 1
            ? 0
            : state.position *
                remaining *
                remaining *
                remaining *
                (1 + 3 * progress + 6 * progress * progress),
        );
        if (progress !== 1) return;
      }
      running.current = false;
      cancelFrame(recoilFrame);
    },
    [rate, advance, write],
  );
  const beginSpring = useCallback(() => {
    if (running.current) return;
    physics.current.at = performance.now();
    running.current = true;
    frame.update(recoil, true);
  }, [recoil]);
  const start = useCallback(() => {
    if (offset.current === 0) return;
    released.current = true;
    if (rate) {
      // Gesture end changes input ownership, not position or spring velocity.
      beginSpring();
      return;
    }
    if (running.current) return;
    running.current = true;
    const state = release.current;
    state.at = performance.now();
    state.position = offset.current;
    state.duration = Math.max(
      0.24,
      Math.cbrt((60 * Math.abs(offset.current)) / 28000),
    );
    frame.update(recoil, true);
  }, [rate, beginSpring, recoil]);
  const stop = useCallback(() => {
    cancelFrame(recoil);
    running.current = false;
    physics.current.velocity = 0;
    outward.current.effort = 0;
  }, [recoil]);
  const cancel = useCallback(() => {
    stop();
    released.current = false;
    write(0);
    flush();
  }, [stop, write, flush]);
  const push = useCallback(
    (delta: number) => {
      if (reduced.current) {
        cancel();
        return;
      }
      if (released.current) return;
      const now = performance.now();
      const state = outward.current;
      // Once a deliberate flick breaks through, let its whole momentum tail
      // follow. A new gesture must earn its own throw, even during a combo.
      const before =
        state.effort >= THROW_THRESHOLD_PX
          ? state.effort
          : state.effort * Math.exp((state.at - now) / EFFORT_DECAY_MS);
      state.at = now;
      state.effort = before + Math.abs(delta);
      if (
        freshGesture.current &&
        (!rate || state.effort >= THROW_THRESHOLD_PX)
      ) {
        freshGesture.current = false;
        onOutwardGesture();
      }
      if (!rate) {
        write(offset.current + delta);
        return;
      }
      const travel = edgeTravel(state.effort) - edgeTravel(before);
      write(offset.current + Math.sign(delta) * travel);
      beginSpring();
    },
    [cancel, write, rate, beginSpring, onOutwardGesture],
  );
  const consume = useCallback(
    (delta: number) => {
      if (delta * offset.current <= 0) return delta;
      // Inward input takes over even while the rail is entirely offscreen.
      outward.current.effort = 0;
      if (!rate) stop();
      released.current = false;
      const taken =
        Math.sign(delta) * Math.min(Math.abs(delta), Math.abs(offset.current));
      write(offset.current - taken);
      flush();
      if (offset.current === 0) stop();
      return delta - taken;
    },
    [rate, stop, write, flush],
  );
  const input = useCallback(
    (event: WheelEvent) => {
      if (reduced.current) return;
      advance(performance.now());
      feed.current?.(event);
    },
    [advance],
  );

  useEffect(() => {
    const rail = railRef.current;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduced.current = media.matches;
    const gestures = WheelGestures({ preventWheelAction: false });
    feed.current = gestures.feedWheel;
    const off = gestures.on("wheel", (state) => {
      // A new hand gesture supersedes inertia; its synthetic end must not start
      // a competing return before the new start immediately takes control.
      if (state.isMomentumCancel) return;
      // The detector initially groups sparse mouse events for 400ms.
      // Don't let a second flick inherit a throw that has already peaked.
      const separateFlick =
        state.previous &&
        state.event.timeStamp - state.previous.event.timeStamp >= 200;
      if (
        !state.isMomentum &&
        !state.isEnding &&
        (state.isStart || separateFlick)
      ) {
        freshGesture.current = true;
        outward.current.effort = 0;
        if (!rate) stop();
        released.current = false;
      }
      if (state.isEnding) start();
    });
    const changeMotion = () => {
      reduced.current = media.matches;
      if (media.matches) cancel();
    };
    const pointer = (event: PointerEvent) => {
      if (offset.current === 0) return;
      const card =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(".desk-card")
          : null;
      if (
        card &&
        railRef.current?.contains(card) &&
        event.isTrusted &&
        event.isPrimary
      )
        card.setPointerCapture(event.pointerId);
      cancel();
    };
    const visibility = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener("pointerdown", pointer, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", cancel, true);
    window.addEventListener("resize", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("popstate", cancel);
    document.addEventListener("visibilitychange", visibility);
    media.addEventListener("change", changeMotion);
    frame.postRender(publish);
    return () => {
      feed.current = null;
      off();
      stop();
      cancelFrame(render);
      cancelFrame(publish);
      offset.current = 0;
      renderedOffset.current = 0;
      released.current = false;
      rail?.style.removeProperty("--rail-edge-x");
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", cancel, true);
      window.removeEventListener("resize", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("popstate", cancel);
      document.removeEventListener("visibilitychange", visibility);
      media.removeEventListener("change", changeMotion);
    };
  }, [railRef, rate, cancel, start, stop, render, publish]);

  return useMemo(
    () => ({ input, push, consume, cancel }),
    [input, push, consume, cancel],
  );
}
