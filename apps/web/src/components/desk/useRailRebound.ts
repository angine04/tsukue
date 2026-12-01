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
  spring?: RailEdgeSpring;
}

/** Native scrolling owns the content; only overflow translates the scrollport. */
export default function useRailRebound({
  railRef,
  onGeometry,
  spring = "medium",
}: ReboundOptions) {
  const rate = Math.sqrt(RAIL_EDGE_SPRINGS[spring]);
  const offset = useRef(0);
  const renderedOffset = useRef(0);
  const reduced = useRef(false);
  const running = useRef(false);
  const released = useRef(false);
  const release = useRef({ at: 0, position: 0, duration: 0 });
  const physics = useRef({ at: 0, velocity: 0 });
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
      // Keep native input immediate. Springs integrate between packets rather
      // than compressing each delta or discarding the browser's momentum tail.
      write(offset.current + delta);
      if (rate) beginSpring();
    },
    [cancel, write, rate, beginSpring],
  );
  const consume = useCallback(
    (delta: number) => {
      if (delta * offset.current <= 0) return delta;
      // Inward input takes over even while the rail is entirely offscreen.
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
      if (state.isStart && !state.isMomentum) {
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
