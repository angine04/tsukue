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
const SOFT_EDGE_PX = 160;
const FREE_THROW_PX = 420;
const SOFT_GAIN = 0.12;
const SCORE_EFFORT_PX = 720;

function edgeTravel(effort: number) {
  if (effort <= SOFT_EDGE_PX) return effort * SOFT_GAIN;
  if (effort >= FREE_THROW_PX)
    return effort - ((1 - SOFT_GAIN) * (SOFT_EDGE_PX + FREE_THROW_PX)) / 2;

  // Integral of a smoothstep gain from SOFT_GAIN to 1. Taking differences
  // makes a coalesced event travel as far as its constituent packets.
  const span = FREE_THROW_PX - SOFT_EDGE_PX;
  const t = (effort - SOFT_EDGE_PX) / span;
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
  // One score per gesture. A new swipe resets eligibility, not the spring.
  const scoreEffort = useRef<number | null>(null);
  const release = useRef({ at: 0, position: 0, duration: 0 });
  const physics = useRef({ at: 0, velocity: 0, drive: 0, direct: 0, width: 0 });
  const outward = useRef({ at: 0, effort: 0 });
  const feed = useRef<ReturnType<typeof WheelGestures>["feedWheel"] | null>(
    null,
  );
  const publish = onGeometry;
  const render = useCallback(() => {
    const rail = railRef.current;
    physics.current.direct = 0;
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
      let elapsed = (now - state.at) / 1000;
      if (elapsed <= 0) return;
      const position = offset.current;
      if (state.drive && Math.abs(position) < state.width) {
        // Slow the spring clock only while a burst would outrun the screen.
        // Bound outward travel by v*t + ½*a*t² (ignoring resistance), not
        // by clipping the resulting position or throwing away its velocity.
        const step = state.width * Math.min(0.1, 5 * elapsed);
        const speed = Math.max(0, state.velocity * Math.sign(position));
        const force = Math.abs(state.drive);
        if ((speed + 0.5 * force * elapsed) * elapsed > step) {
          elapsed =
            (2 * step) / (speed + Math.sqrt(speed * speed + 2 * force * step));
        }
      }
      // Exact critical spring with a decaying drive for large impulses:
      // x'' + 2r*x' + r²*x = drive, drive' = -r*drive. Travel and return
      // share the same velocity, with no animation handoff at the peak.
      const blend =
        state.velocity + rate * position + 0.5 * state.drive * elapsed;
      const decay = Math.exp(-rate * elapsed);
      const next = (position + blend * elapsed) * decay;
      const velocity =
        (state.velocity + (state.drive - rate * blend) * elapsed) * decay;
      const done =
        next * position <= 0 ||
        (Math.abs(next) < 0.02 && Math.abs(velocity) < 0.1);
      state.at = now;
      state.velocity = done ? 0 : velocity;
      state.drive = done ? 0 : state.drive * decay;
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
    physics.current.drive = 0;
    physics.current.direct = 0;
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
      const decay = Math.exp((state.at - now) / EFFORT_DECAY_MS);
      const before = state.effort * decay;
      state.at = now;
      state.effort = before + Math.abs(delta);
      if (scoreEffort.current !== null) {
        scoreEffort.current = scoreEffort.current * decay + Math.abs(delta);
        if (!rate || scoreEffort.current >= SCORE_EFFORT_PX) {
          scoreEffort.current = null;
          onOutwardGesture();
        }
      }
      if (!rate) {
        write(offset.current + delta);
        return;
      }
      const travel = edgeTravel(state.effort) - edgeTravel(before);
      const motion = physics.current;
      const direction = Math.sign(delta);
      // Keep small steps direct, even on the first frame. Feed the rest of
      // a burst into the spring, rather than teleporting past the viewport.
      motion.width = railRef.current!.clientWidth;
      const room = Math.max(0, motion.width * 0.1 - motion.direct);
      const direct = Math.min(room, travel);
      motion.direct += direct;
      // A drive contributes ½ F t² exp(-rt), peaking at t = 2/r.
      // Normalize its peak to the remaining travel, independent of stiffness.
      motion.drive +=
        direction * (travel - direct) * rate * rate * (Math.E ** 2 / 2);
      write(offset.current + direction * direct);
      beginSpring();
    },
    [cancel, write, rate, beginSpring, onOutwardGesture, railRef],
  );
  const consume = useCallback(
    (delta: number) => {
      if (delta * offset.current <= 0) return delta;
      // Inward input takes over even while the rail is entirely offscreen.
      const motion = physics.current;
      motion.drive = 0;
      if (motion.velocity * offset.current > 0) motion.velocity = 0;
      outward.current.effort = 0;
      if (scoreEffort.current !== null) scoreEffort.current = 0;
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
        scoreEffort.current = 0;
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
