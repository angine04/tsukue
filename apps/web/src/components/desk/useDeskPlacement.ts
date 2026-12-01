import { animate, type MotionValue } from "framer-motion";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type RefObject,
} from "react";

export interface DeskPlacement {
  x: MotionValue<number>;
  y: MotionValue<number>;
  /** Maximum horizontal fan displacement, measured with the card's material. */
  fan: number;
}

interface Candidate {
  id: number;
  index: number;
  card: HTMLElement;
  slot: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  dragging: boolean;
}

interface PlacementOptions {
  placements: readonly DeskPlacement[];
  railRef: RefObject<HTMLUListElement | null>;
  draggingIndexRef: RefObject<number | null>;
  orderRef: RefObject<Set<number>>;
  layerDirtyRef: RefObject<boolean>;
  holdFocusRef: RefObject<boolean>;
  resetKey: number;
  onTakeControl: (index: number) => void;
  onGeometry: () => void;
  onChange?: (dirty: boolean) => void;
}

const DRAG_DISTANCE = 6;
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/** Gentle resistance, capped at 24px even if the pointer leaves the viewport. */
function resistedDelta(value: number, min: number, max: number) {
  const edge = clamp(value, min, max);
  const overflow = value - edge;
  return edge + (overflow * 0.2) / (1 + Math.abs(overflow) / 120);
}
export const isPlaced = (placement: DeskPlacement) =>
  placement.x.get() !== 0 || placement.y.get() !== 0;

export default function useDeskPlacement({
  placements,
  railRef,
  draggingIndexRef,
  orderRef,
  layerDirtyRef,
  holdFocusRef,
  resetKey,
  onTakeControl,
  onGeometry,
  onChange,
}: PlacementOptions) {
  const candidateRef = useRef<Candidate | null>(null);
  const suppressedClickRef = useRef<number | null>(null);
  const touchRef = useRef<{
    id: number;
    index: number;
    x: number;
    y: number;
  } | null>(null);
  /** New input cancels both edge returns and explicit desk resets. */
  const resetsRef = useRef(new Map<number, { stop: () => void }[]>());
  const previousResetRef = useRef(resetKey);

  const report = useCallback(() => {
    let dirty = false;
    for (let index = 0; index < placements.length; index++) {
      if (isPlaced(placements[index])) dirty = true;
      else orderRef.current.delete(index);
    }
    layerDirtyRef.current = true;
    onChange?.(dirty);
    onGeometry();
  }, [placements, orderRef, layerDirtyRef, onChange, onGeometry]);

  const stopReset = useCallback((index: number) => {
    const animations = resetsRef.current.get(index);
    if (!animations) return;
    resetsRef.current.delete(index);
    for (const animation of animations) animation.stop();
  }, []);

  const finish = useCallback(() => {
    const candidate = candidateRef.current;
    if (!candidate) return;
    candidateRef.current = null;
    delete candidate.slot.dataset.pointerDown;
    delete candidate.slot.dataset.dragging;
    draggingIndexRef.current = null;
    if (candidate.dragging) {
      suppressedClickRef.current = candidate.index;
      const placement = placements[candidate.index];
      const x =
        candidate.x +
        clamp(placement.x.get() - candidate.x, candidate.minX, candidate.maxX);
      const y =
        candidate.y +
        clamp(placement.y.get() - candidate.y, candidate.minY, candidate.maxY);
      if (x !== placement.x.get() || y !== placement.y.get()) {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          placement.x.set(x);
          placement.y.set(y);
        } else {
          const transition = {
            type: "tween",
            duration: 0.18,
            ease: [0.22, 1, 0.36, 1],
            onComplete: report,
          } as const;
          resetsRef.current.set(candidate.index, [
            animate(placement.x, x, transition),
            animate(placement.y, y, transition),
          ]);
        }
      }
    }
    if (candidate.card.hasPointerCapture(candidate.id))
      candidate.card.releasePointerCapture(candidate.id);
    report();
  }, [draggingIndexRef, placements, report]);

  useEffect(() => {
    const unsubscribes = placements.flatMap((placement) => [
      placement.x.on("change", onGeometry),
      placement.y.on("change", onGeometry),
    ]);
    return () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  }, [placements, onGeometry]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const down = (event: PointerEvent) => {
      if (candidateRef.current && candidateRef.current.id !== event.pointerId)
        finish();
      suppressedClickRef.current = null;
      const target = event.target instanceof Element ? event.target : null;
      const slot = target?.closest<HTMLElement>("[data-slot]");
      const card = target?.closest<HTMLElement>(".desk-card");
      if (!slot || !card) return;
      const index = Number(slot.dataset.slot);
      const placement = placements[index];
      if (!placement) return;
      if (event.pointerType === "touch") {
        touchRef.current = {
          id: event.pointerId,
          index,
          x: event.clientX,
          y: event.clientY,
        };
        return;
      }
      if (
        event.pointerType !== "mouse" ||
        !event.isPrimary ||
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return;
      onTakeControl(index);
      stopReset(index);
      holdFocusRef.current = true;
      const bounds = rail.getBoundingClientRect();
      const box = card.getBoundingClientRect();
      // Do not jump a previously cropped card inward when it is first picked up.
      const left = Math.max(0, bounds.left + rail.clientLeft);
      const right = Math.min(
        document.documentElement.clientWidth,
        bounds.left + rail.clientLeft + rail.clientWidth,
      );
      const top = Math.max(0, bounds.top + rail.clientTop);
      const bottom = Math.min(
        innerHeight,
        bounds.top + rail.clientTop + rail.clientHeight,
      );
      candidateRef.current = {
        id: event.pointerId,
        index,
        card,
        slot,
        startX: event.clientX,
        startY: event.clientY,
        x: placement.x.get(),
        y: placement.y.get(),
        minX: Math.min(0, left - box.left),
        maxX: Math.max(0, right - box.right),
        minY: Math.min(0, top - box.top),
        maxY: Math.max(0, bottom - box.bottom),
        dragging: false,
      };
      slot.dataset.pointerDown = "";
    };
    const move = (event: PointerEvent) => {
      const touch = touchRef.current;
      if (
        touch?.id === event.pointerId &&
        Math.hypot(event.clientX - touch.x, event.clientY - touch.y) >=
          DRAG_DISTANCE
      ) {
        suppressedClickRef.current = touch.index;
        holdFocusRef.current = false;
        const rail = railRef.current;
        if (rail && rail.dataset.input !== "touch")
          rail.dataset.input = "touch";
      }
      const candidate = candidateRef.current;
      if (!candidate || candidate.id !== event.pointerId) return;
      const dx = event.clientX - candidate.startX;
      const dy = event.clientY - candidate.startY;
      if (!candidate.dragging) {
        if (Math.hypot(dx, dy) < DRAG_DISTANCE) return;
        candidate.dragging = true;
        candidate.slot.dataset.dragging = "";
        draggingIndexRef.current = candidate.index;
        orderRef.current.delete(candidate.index);
        orderRef.current.add(candidate.index);
        layerDirtyRef.current = true;
        candidate.card.setPointerCapture(event.pointerId);
      }
      if (event.cancelable) event.preventDefault();
      const placement = placements[candidate.index];
      placement.x.set(
        candidate.x + resistedDelta(dx, candidate.minX, candidate.maxX),
      );
      placement.y.set(
        candidate.y + resistedDelta(dy, candidate.minY, candidate.maxY),
      );
    };
    const up = (event: PointerEvent) => {
      if (touchRef.current?.id === event.pointerId) touchRef.current = null;
      if (candidateRef.current?.id === event.pointerId) finish();
    };
    const cancel = (event: PointerEvent) => {
      const touch = touchRef.current;
      if (touch?.id === event.pointerId) {
        suppressedClickRef.current = touch.index;
        touchRef.current = null;
        holdFocusRef.current = false;
      }
      if (candidateRef.current?.id === event.pointerId) finish();
    };
    const blur = () => {
      touchRef.current = null;
      finish();
    };
    rail.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    rail.addEventListener("lostpointercapture", up);
    window.addEventListener("blur", blur);
    window.addEventListener("resize", blur);
    return () => {
      rail.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      rail.removeEventListener("lostpointercapture", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", blur);
      const candidate = candidateRef.current;
      candidateRef.current = null;
      if (candidate) {
        delete candidate.slot.dataset.pointerDown;
        delete candidate.slot.dataset.dragging;
        if (candidate.card.hasPointerCapture(candidate.id))
          candidate.card.releasePointerCapture(candidate.id);
      }
      draggingIndexRef.current = null;
    };
  }, [
    placements,
    railRef,
    draggingIndexRef,
    orderRef,
    layerDirtyRef,
    holdFocusRef,
    onTakeControl,
    stopReset,
    finish,
  ]);

  useLayoutEffect(() => {
    if (previousResetRef.current === resetKey) return;
    previousResetRef.current = resetKey;
    finish();
    holdFocusRef.current = true;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    for (let index = 0; index < placements.length; index++) {
      stopReset(index);
      const placement = placements[index];
      if (!isPlaced(placement)) continue;
      if (reduced) {
        placement.x.set(0);
        placement.y.set(0);
      } else {
        const transition = {
          type: "tween",
          duration: 0.28,
          ease: [0.22, 1, 0.36, 1],
          onComplete: report,
        } as const;
        resetsRef.current.set(index, [
          animate(placement.x, 0, transition),
          animate(placement.y, 0, transition),
        ]);
      }
    }
    report();
  }, [resetKey, placements, stopReset, finish, holdFocusRef, report]);

  useEffect(() => {
    const resets = resetsRef.current;
    return () => {
      for (const animations of resets.values())
        for (const animation of animations) animation.stop();
      resets.clear();
    };
  }, [placements]);

  const isPressing = useCallback(
    (index: number) => candidateRef.current?.index === index,
    [],
  );
  const consumeClick = useCallback((index: number, detail: number) => {
    const suppress = detail > 0 && suppressedClickRef.current === index;
    suppressedClickRef.current = null;
    return suppress;
  }, []);
  const nudge = useCallback(
    (index: number, dx: number, dy: number) => {
      const placement = placements[index];
      const rail = railRef.current;
      const card = rail?.querySelector<HTMLElement>(
        `[data-slot="${index}"] .desk-card`,
      );
      if (!placement || !rail || !card) return;
      onTakeControl(index);
      stopReset(index);
      holdFocusRef.current = true;
      const bounds = rail.getBoundingClientRect();
      const box = card.getBoundingClientRect();
      placement.x.set(
        placement.x.get() +
          clamp(
            dx,
            Math.min(0, Math.max(0, bounds.left) - box.left),
            Math.max(0, Math.min(innerWidth, bounds.right) - box.right),
          ),
      );
      placement.y.set(
        placement.y.get() +
          clamp(
            dy,
            Math.min(0, Math.max(0, bounds.top) - box.top),
            Math.max(0, Math.min(innerHeight, bounds.bottom) - box.bottom),
          ),
      );
      orderRef.current.delete(index);
      orderRef.current.add(index);
      report();
    },
    [
      placements,
      railRef,
      onTakeControl,
      stopReset,
      holdFocusRef,
      orderRef,
      report,
    ],
  );

  return { isPressing, consumeClick, cancelPointer: finish, nudge };
}
