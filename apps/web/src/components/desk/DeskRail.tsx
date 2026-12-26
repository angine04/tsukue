import { cancelFrame, frame, motion, motionValue } from "framer-motion";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import { useI18n } from "../../hooks/useI18n";
import { cardLayoutId, type DeskItem } from "../../lib/cards";
import DeskCard, { type DeskCardPoseBinding } from "./DeskCard";
import useDeskPlacement, { isPlaced } from "./useDeskPlacement";
import useDeskEntrance from "./useDeskEntrance";
import useDeskWheel from "./useDeskWheel";
import useRailRebound, { type RailEdgeSpring } from "./useRailRebound";

/**
 * The rail is laid out as a straight, scrollable row — that keeps native
 * scrolling and tab order intact — then each card is displaced onto a curve
 * per frame. A literal `offset-path` would bend the same way, but its
 * arc-length parameterisation cannot be derived from a layout position, so
 * cards would bunch towards the ends. A parabola from the card's normalised
 * distance is exact and costs one multiply.
 *
 * Scrolling uses cached slot geometry. CSS keeps the static fallback, while
 * numeric MotionValues own the enhanced card transforms so layout projection
 * knows the actual rotation and scale. Lighting reads those transforms after
 * Motion's render batch, not the previous frame's CSS matrix.
 */
const MAX_RAIL_X = 1.5;

/** Explicit moves are deliberate, so they animate onto the card. */
const NAV_MS = 340;

/** Optional geometry observer for rendering desk lighting. */
export type DeskRailGeometryListener = (
  rail: HTMLUListElement,
  centres: readonly number[],
  nearest: number,
  layoutChanged: boolean,
) => void;

interface DeskRailProps {
  items: DeskItem[];
  lang: string;
  focusedIndex: number;
  onFocusIndex: (index: number) => void;
  onOpenArticle: (item: DeskItem) => void;
  /** The requested sheet holds focus while its HTML is still loading. */
  opening?: boolean;
  /** Only a fresh homepage load throws cards onto the desk. */
  entrance?: boolean;
  edgeSpring?: RailEdgeSpring;
  /** Layout id of the open sheet, so its card can step out of the document. */
  expandedLayoutId?: string;
  placementResetKey?: number;
  distanceFeedbackRef?: RefObject<HTMLParagraphElement | null>;
  onPlacementsChange?: (dirty: boolean) => void;
  onGeometry?: DeskRailGeometryListener;
  onScrollActivity: (scrolling: boolean) => void;
  onLayoutAnimationStart?: () => void;
  onLayoutAnimationComplete?: () => void;
}

function DeskRail({
  items,
  lang,
  focusedIndex,
  onFocusIndex,
  onOpenArticle,
  opening = false,
  entrance = false,
  edgeSpring,
  expandedLayoutId,
  placementResetKey = 0,
  distanceFeedbackRef,
  onPlacementsChange,
  onGeometry,
  onScrollActivity,
  onLayoutAnimationStart,
  onLayoutAnimationComplete,
}: DeskRailProps) {
  const { t } = useI18n(lang);
  const railRef = useRef<HTMLUListElement>(null);
  const navFrameRef = useRef(0);
  const transitioningCardsRef = useRef(new Set<HTMLElement>());
  /** Measured once per layout change; scrolling never changes these. */
  const slotsRef = useRef<(HTMLElement | null)[]>([]);
  const centresRef = useRef<number[]>([]);
  const halfRef = useRef(480);
  const railXRef = useRef<number[]>([]);
  const zFocusRef = useRef(-1);
  const posesRef = useRef<(DeskCardPoseBinding | null)[]>([]);
  const lightingNearestRef = useRef(0);
  const layoutDirtyRef = useRef(true);
  const layoutCompleteRef = useRef(false);
  const placements = useMemo(
    () => items.map(() => ({ x: motionValue(0), y: motionValue(0), fan: 0 })),
    [items],
  );
  const draggingIndexRef = useRef<number | null>(null);
  const placementOrderRef = useRef(new Set<number>());
  const placementLayerDirtyRef = useRef(false);
  const holdPlacementFocusRef = useRef(false);

  const registerPose = useCallback(
    (index: number, binding: DeskCardPoseBinding | null) => {
      posesRef.current[index] = binding;
      railXRef.current[index] = Number.NaN;
    },
    [],
  );

  const publishGeometry = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    if (layoutDirtyRef.current)
      onGeometry?.(rail, centresRef.current, lightingNearestRef.current, true);
    onGeometry?.(rail, centresRef.current, lightingNearestRef.current, false);
    layoutDirtyRef.current = false;
    if (layoutCompleteRef.current) {
      layoutCompleteRef.current = false;
      onLayoutAnimationComplete?.();
    }
  }, [onGeometry, onLayoutAnimationComplete]);
  const rebound = useRailRebound({
    railRef,
    onGeometry: publishGeometry,
    spring: edgeSpring,
  });

  const stopNavigation = useCallback(() => {
    if (navFrameRef.current) cancelAnimationFrame(navFrameRef.current);
    navFrameRef.current = 0;
  }, []);
  const focusedIndexRef = useRef(focusedIndex);
  const navTargetRef = useRef<number | null>(null);
  const pointerSelectionRef = useRef<{
    index: number;
    fullyVisible: boolean;
  } | null>(null);
  const openingRef = useRef(opening);
  const previousExpandedLayoutIdRef = useRef(expandedLayoutId);

  useLayoutEffect(() => {
    openingRef.current = opening;
    if (opening) stopNavigation();
  }, [opening, stopNavigation]);

  /**
   * `settleOn` runs from an animation callback and needs the latest geometry
   * pass, which is declared below it — a ref keeps that from becoming a
   * dependency cycle.
   */
  const updateRailGeometryRef = useRef<(() => void) | null>(null);

  const targetFor = useCallback(
    (index: number) => {
      const rail = railRef.current;
      const centre = centresRef.current[index];
      if (!rail || rail.clientWidth === 0 || centre === undefined) return null;
      const placement = placements[index];
      const offset = placement?.x.get() ?? 0;
      const half = rail.clientWidth / 2;
      const fan = placement?.fan ?? 0;
      // Solve q + fan * clamp(3q / half, -1, 1) + userOffset = 0.
      let q = -offset / (1 + (3 * fan) / half);
      if (Math.abs(q) > half / 3) q = -offset - Math.sign(q) * fan;
      return centre - half - q;
    },
    [placements],
  );

  const isCardFullyVisible = useCallback((index: number) => {
    const rail = railRef.current;
    const card = slotsRef.current[index]?.querySelector(".desk-card");
    if (!rail || !card) return false;
    const bounds = rail.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const left = bounds.left + rail.clientLeft;
    const right = Math.min(
      document.documentElement.clientWidth,
      left + rail.clientWidth,
    );
    // Centring can only fix horizontal clipping. In a short viewport or at
    // high zoom, requiring all four corners would make the card unopenable.
    return (
      (box.left >= Math.max(0, left) && box.right <= right) ||
      (box.width >= rail.clientWidth &&
        Math.abs(box.left + box.right - left - right) < 2)
    );
  }, []);

  /**
   * Read every card box once and keep it. These are layout positions in the
   * rail's content space, so they are invariant under scrolling — re-reading
   * them per frame forced a style flush for nothing.
   *
   * Measured from rects rather than `offsetLeft`, which is rounded to whole
   * pixels: a card sitting at 1234.6px would be reported at 1235, and the
   * error compounds across the slots ahead of it.
   */
  const measure = useCallback(() => {
    const rail = railRef.current;
    if (!rail || rail.clientWidth === 0 || rail.clientHeight === 0) return;
    const railRect = rail.getBoundingClientRect();
    const scroll = rail.scrollLeft;
    const slots: (HTMLElement | null)[] = [];
    const centres: number[] = [];
    for (let index = 0; index < items.length; index += 1) {
      const slot =
        rail.querySelector<HTMLElement>(`[data-slot="${index}"]`) ?? null;
      slots.push(slot);
      if (!slot) {
        centres.push(Number.NaN);
        continue;
      }
      const rect = slot.getBoundingClientRect();
      centres.push(rect.left - railRect.left + scroll + rect.width / 2);
      posesRef.current[index]?.measure();
    }
    slotsRef.current = slots;
    centresRef.current = centres;
    halfRef.current = rail.clientWidth / 2 || 1;
    railXRef.current = [];
    layoutDirtyRef.current = true;
  }, [items.length]);

  /**
   * The rail's leading and trailing padding must match the width of the cards
   * actually sitting at each end, because that is what lets them reach the
   * centre. Card widths vary (`wide`, `compact`, `name-card`), and a single
   * --card-width assumption left the narrower About card 56px short of centre.
   */
  const syncRailPadding = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const cardWidth = (index: number) =>
      rail.querySelector<HTMLElement>(`[data-slot="${index}"] .desk-card`)
        ?.offsetWidth;
    const first = cardWidth(0);
    const last = cardWidth(items.length - 1);
    if (first) {
      rail.style.setProperty("--rail-edge-start", `${first}px`);
    }
    if (last) {
      rail.style.setProperty("--rail-edge-end", `${last}px`);
    }
  }, [items.length]);

  /** Re-measure after anything that can change the layout. */
  const remeasure = useCallback(() => {
    syncRailPadding();
    measure();
  }, [measure, syncRailPadding]);

  /** Stable slot layout makes a single measure-and-scroll pass exact. */
  const settleOn = useCallback(
    (index: number) => {
      const rail = railRef.current;
      if (!rail) return;

      remeasure();
      const target = targetFor(index);
      if (target !== null && Math.abs(rail.scrollLeft - target) >= 0.5) {
        rail.scrollLeft = target;
      }

      updateRailGeometryRef.current?.();
    },
    [remeasure, targetFor],
  );

  /**
   * Hand-rolled rather than `scrollTo({ behavior: "smooth" })`: the native
   * curve is fixed and front-loaded, which reads as a lurch over one card's
   * travel, and it cannot be tuned. easeInOutCubic leaves and arrives gently.
   */
  const animateTo = useCallback(
    (target: number, duration: number, onSettled: () => void) => {
      const rail = railRef.current;
      if (!rail) return;
      if (navFrameRef.current) cancelAnimationFrame(navFrameRef.current);

      // Mandatory snapping would round every individual animation frame.
      rail.dataset.input = "pointer";
      const start = rail.scrollLeft;
      const delta = target - start;
      if (Math.abs(delta) < 1) {
        navFrameRef.current = 0;
        onSettled();
        return;
      }

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        rail.scrollLeft = target;
        navFrameRef.current = 0;
        onSettled();
        return;
      }

      const began = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - began) / duration);
        const eased =
          progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
        rail.scrollLeft = start + delta * eased;
        if (progress < 1) {
          navFrameRef.current = requestAnimationFrame(step);
        } else {
          navFrameRef.current = 0;
          onSettled();
        }
      };
      navFrameRef.current = requestAnimationFrame(step);
    },
    [],
  );

  const centerOn = useCallback(
    (index: number, duration = NAV_MS) => {
      const target = targetFor(index);
      if (target === null) return;

      animateTo(target, duration, () => settleOn(index));
    },
    [animateTo, settleOn, targetFor],
  );

  /** Cached geometry drives CSS fallback and MotionValues without React renders. */
  const updateRailGeometry = useCallback(() => {
    const rail = railRef.current;
    if (!rail || rail.clientWidth === 0 || rail.clientHeight === 0) return;

    const centre = rail.scrollLeft + rail.clientWidth / 2;
    const half = halfRef.current;
    const centres = centresRef.current;
    const slots = slotsRef.current;
    const cached = railXRef.current;

    let nearest = 0;
    let closest = Number.POSITIVE_INFINITY;

    for (let index = 0; index < centres.length; index += 1) {
      const slotCentre = centres[index];
      if (Number.isNaN(slotCentre)) continue;

      const distance = Math.abs(
        slotCentre + placements[index].x.get() - centre,
      );
      if (distance < closest) {
        closest = distance;
        nearest = index;
      }

      const x = Math.max(
        -MAX_RAIL_X,
        Math.min(MAX_RAIL_X, (slotCentre - centre) / half),
      );

      // A distance epsilon quantizes fine input into visible catch-up steps.
      if (cached[index] === x) continue;
      cached[index] = x;
      slots[index]?.style.setProperty("--rail-x", x.toFixed(4));
      posesRef.current[index]?.update(x);
    }

    // Paint by current geometric distance, even during wheel momentum. A
    // final scroll event is not guaranteed, so deferring this can leave the
    // previous card painted above the newly focused one indefinitely.
    if (nearest !== zFocusRef.current || placementLayerDirtyRef.current) {
      zFocusRef.current = nearest;
      for (let index = 0; index < slots.length; index += 1) {
        slots[index]?.style.setProperty(
          "z-index",
          String(100 - Math.abs(index - nearest)),
        );
      }
      let layer = 200;
      for (const index of placementOrderRef.current) {
        slots[index]?.style.setProperty("z-index", String(layer++));
      }
      if (draggingIndexRef.current !== null)
        slots[draggingIndexRef.current]?.style.setProperty("z-index", "300");
      placementLayerDirtyRef.current = false;
    }

    // A requested article owns focus while loading and while its rail move runs.
    if (
      !openingRef.current &&
      !navFrameRef.current &&
      !holdPlacementFocusRef.current &&
      draggingIndexRef.current === null &&
      nearest !== focusedIndexRef.current
    ) {
      focusedIndexRef.current = nearest;
      onFocusIndex(nearest);
    }
    lightingNearestRef.current = nearest;
    frame.postRender(publishGeometry);
  }, [onFocusIndex, publishGeometry, placements]);

  useEffect(() => {
    updateRailGeometryRef.current = updateRailGeometry;
  }, [updateRailGeometry]);

  useLayoutEffect(() => {
    remeasure();
    if (
      expandedLayoutId &&
      expandedLayoutId !== previousExpandedLayoutIdRef.current
    ) {
      const index = items.findIndex(
        (item) =>
          item.kind === "article" && cardLayoutId(item) === expandedLayoutId,
      );
      if (index >= 0) {
        focusedIndexRef.current = index;
        navTargetRef.current = index;
        // Start with the shared-layout sheet, not before its HTML is available.
        if (isPlaced(placements[index])) holdPlacementFocusRef.current = true;
        else centerOn(index);
      }
    }
    previousExpandedLayoutIdRef.current = expandedLayoutId;
    updateRailGeometryRef.current?.();
  }, [expandedLayoutId, remeasure, centerOn, items, placements]);

  // Pose updates, DOM transforms and shader sampling share Motion's frame.
  const processGeometryFrame = useCallback(
    function sampleGeometryFrame() {
      updateRailGeometry();
      for (const card of transitioningCardsRef.current) {
        if (!card.isConnected) transitioningCardsRef.current.delete(card);
      }
      if (transitioningCardsRef.current.size > 0)
        frame.update(sampleGeometryFrame);
    },
    [updateRailGeometry],
  );
  const handleScroll = useCallback(() => {
    frame.update(processGeometryFrame);
  }, [processGeometryFrame]);

  const takePlacementControl = useCallback(
    (index: number) => {
      stopNavigation();
      if (focusedIndexRef.current !== index) {
        focusedIndexRef.current = index;
        onFocusIndex(index);
      }
    },
    [onFocusIndex, stopNavigation],
  );
  const placementControls = useDeskPlacement({
    placements,
    railRef,
    draggingIndexRef,
    orderRef: placementOrderRef,
    layerDirtyRef: placementLayerDirtyRef,
    holdFocusRef: holdPlacementFocusRef,
    resetKey: placementResetKey,
    onTakeControl: takePlacementControl,
    onGeometry: handleScroll,
    onChange: onPlacementsChange,
  });
  const handlePointerLighting = useCallback(
    (event: React.PointerEvent<HTMLUListElement>) => {
      const rail = railRef.current;
      if (rail && rail.dataset.placementPointer !== event.pointerType)
        rail.dataset.placementPointer = event.pointerType;
      const card = (event.target as HTMLElement).closest(".desk-card");
      if (!card) return;
      const related = event.relatedTarget;
      if (related instanceof Node && card.contains(related)) return;
      updateRailGeometry();
    },
    [updateRailGeometry],
  );

  const handleTransitionRun = useCallback(
    (event: React.TransitionEvent<HTMLUListElement>) => {
      const card = event.target as HTMLElement;
      if (
        event.nativeEvent.propertyName !== "--card-hover-y" ||
        !card.matches(".desk-card")
      )
        return;
      transitioningCardsRef.current.add(card);
      handleScroll();
    },
    [handleScroll],
  );

  const handleTransitionEnd = useCallback(
    (event: React.TransitionEvent<HTMLUListElement>) => {
      const card = event.target as HTMLElement;
      if (
        event.nativeEvent.propertyName !== "--card-hover-y" ||
        !card.matches(".desk-card")
      )
        return;
      transitioningCardsRef.current.delete(card);
      handleScroll();
    },
    [handleScroll],
  );

  const handleLayoutAnimationComplete = useCallback(() => {
    layoutCompleteRef.current = true;
    updateRailGeometryRef.current?.();
  }, []);

  const moveTo = useCallback(
    (index: number, duration = NAV_MS) => {
      const next = Math.min(items.length - 1, Math.max(0, index));
      if (next !== focusedIndexRef.current) {
        focusedIndexRef.current = next;
        onFocusIndex(next);
      }
      navTargetRef.current = next;
      holdPlacementFocusRef.current = isPlaced(placements[next]);
      centerOn(next, duration);
      slotsRef.current[next]
        ?.querySelector("a")
        ?.focus({ preventScroll: true });
    },
    [centerOn, items.length, onFocusIndex, placements],
  );

  // Seat the focused card on first paint, before any scrolling happens.
  // Mount-only on purpose: later focus changes animate through centerOn, and
  // re-running this on every focusedIndex change would fight that animation.
  useEffect(() => {
    settleOn(focusedIndex);
  }, []);

  const entrancePhase = useDeskEntrance({
    enabled: entrance,
    railRef,
    slotsRef,
    posesRef,
    onGeometry: publishGeometry,
  });

  useEffect(() => {
    // History restoration can choose a card without a rail gesture. Internal
    // gestures update the ref before React state, so they do not enter here.
    if (focusedIndexRef.current === focusedIndex) return;
    focusedIndexRef.current = focusedIndex;
    stopNavigation();
    settleOn(focusedIndex);
  }, [focusedIndex, settleOn, stopNavigation]);

  useEffect(() => {
    let width = railRef.current?.clientWidth ?? 0;
    let height = railRef.current?.clientHeight ?? 0;
    const onResize = () => {
      const rail = railRef.current;
      if (!rail || rail.clientWidth === 0 || rail.clientHeight === 0) return;
      const resized =
        rail.clientWidth !== width || rail.clientHeight !== height;
      width = rail.clientWidth;
      height = rail.clientHeight;
      // Hidden frames have no layout. Re-showing an unchanged viewport must
      // not turn an unsnapped desktop position into a centring request.
      if (resized) {
        stopNavigation();
        settleOn(focusedIndexRef.current);
      } else {
        remeasure();
        updateRailGeometryRef.current?.();
      }
      handleScroll();
    };
    window.addEventListener("resize", onResize);
    // An embedded desk can resize without its own window resizing.
    const observer = onGeometry ? new ResizeObserver(onResize) : null;
    if (railRef.current) observer?.observe(railRef.current);
    return () => {
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
    };
  }, [handleScroll, settleOn, remeasure, onGeometry, stopNavigation]);

  useEffect(
    () => () => {
      cancelFrame(processGeometryFrame);
      if (navFrameRef.current) cancelAnimationFrame(navFrameRef.current);
      transitioningCardsRef.current.clear();
      cancelFrame(publishGeometry);
    },
    [processGeometryFrame, publishGeometry],
  );

  const takeWheelControl = useCallback(() => {
    placementControls.cancelPointer();
    holdPlacementFocusRef.current = false;
    stopNavigation();
  }, [placementControls.cancelPointer, stopNavigation]);
  useDeskWheel(railRef, rebound, takeWheelControl, handleScroll);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    let idle = 0;
    let touching = false;
    let scrolling = false;
    let panStart = 0;

    const settleScroll = () => {
      if (touching) return;
      clearTimeout(idle);
      if (
        rail.dataset.input === "pan" &&
        rail.scrollLeft !== panStart &&
        !openingRef.current &&
        !navFrameRef.current
      ) {
        // The first swipe from between two snap points started unsnapped.
        // Only align it after the browser has finished its momentum.
        centerOn(lightingNearestRef.current, 180);
      }
      if (navFrameRef.current) {
        waitForIdle();
      } else if (scrolling) {
        scrolling = false;
        onScrollActivity(false);
      }
    };
    const waitForIdle = () => {
      clearTimeout(idle);
      idle = window.setTimeout(settleScroll, 140);
    };
    const scroll = () => {
      if (!scrolling) {
        scrolling = true;
        onScrollActivity(true);
      }
      if (!touching) waitForIdle();
      handleScroll();
    };
    const touch = (event: TouchEvent) => {
      touching = event.touches.length > 0;
      if (!touching && scrolling) waitForIdle();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary) return;
      stopNavigation();
      pointerSelectionRef.current = null;
      const pan = event.pointerType === "touch" || event.pointerType === "pen";
      panStart = rail.scrollLeft;
      const centre = centresRef.current[lightingNearestRef.current];
      // Enabling mandatory snap between slots moves the rail immediately,
      // before the browser can decide whether this is a tap or a swipe.
      const aligned = Math.abs(panStart + halfRef.current - centre) < 1;
      rail.dataset.input = pan ? (aligned ? "touch" : "pan") : "pointer";
      const slot = (event.target as Element).closest<HTMLElement>(
        "[data-slot]",
      );
      if (!slot) return;
      const index = Number(slot.dataset.slot);
      if (Number.isNaN(index)) return;
      const placed = isPlaced(placements[index]);
      if (placed && pan) rail.dataset.input = "pan";
      // Browser focus may centre this card before the click is dispatched.
      pointerSelectionRef.current = {
        index,
        fullyVisible: isCardFullyVisible(index),
      };
      if (placed)
        slot.querySelector<HTMLAnchorElement>(".desk-card")?.focus({
          preventScroll: true,
        });
    };
    const onPointerCancel = () => {
      pointerSelectionRef.current = null;
    };

    rail.addEventListener("scroll", scroll, { passive: true });
    rail.addEventListener("touchstart", touch, { passive: true });
    rail.addEventListener("touchend", touch, { passive: true });
    rail.addEventListener("touchcancel", touch, { passive: true });
    rail.addEventListener("pointerdown", onPointerDown, { passive: true });
    rail.addEventListener("pointercancel", onPointerCancel, { passive: true });
    return () => {
      clearTimeout(idle);
      if (scrolling) onScrollActivity(false);
      rail.removeEventListener("scroll", scroll);
      rail.removeEventListener("touchstart", touch);
      rail.removeEventListener("touchend", touch);
      rail.removeEventListener("touchcancel", touch);
      rail.removeEventListener("pointerdown", onPointerDown);
      rail.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [
    centerOn,
    handleScroll,
    isCardFullyVisible,
    onScrollActivity,
    placements,
    stopNavigation,
  ]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    if (
      event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    ) {
      event.preventDefault();
      const slot = (event.target as Element).closest<HTMLElement>(
        "[data-slot]",
      );
      const index = slot ? Number(slot.dataset.slot) : focusedIndexRef.current;
      placementControls.nudge(
        index,
        event.key === "ArrowLeft" ? -20 : event.key === "ArrowRight" ? 20 : 0,
        event.key === "ArrowUp" ? -20 : event.key === "ArrowDown" ? 20 : 0,
      );
      return;
    }
    if (event.key === "Escape") placementControls.cancelPointer();
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    holdPlacementFocusRef.current = false;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveTo(focusedIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      moveTo(focusedIndex + 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveTo(items.length - 1);
    } else if (event.key === "Enter") {
      // The card is a real link, so Enter would navigate to the article route
      // and reload the page. AGENTS 8.1 asks the focused card to open, which
      // for a mouse is the sheet, so do the same here. The About card has no
      // sheet and is left to follow its link.
      const focused = items[focusedIndexRef.current];
      if (focused?.kind === "article") {
        event.preventDefault();
        onOpenArticle(focused);
      }
    }
  };

  const handleFocus = (event: React.FocusEvent<HTMLUListElement>) => {
    const slot = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-slot]",
    );
    if (!slot) return;
    const index = Number(slot.dataset.slot);
    if (Number.isNaN(index)) return;
    if (placementControls.isPressing(index)) return;
    const press = pointerSelectionRef.current;
    // Pointer activation handles visible or placed paper without focus scrolling.
    if (press?.index === index) return;
    // A move focuses its own destination; that is not a new request to honour.
    if (navFrameRef.current && index === navTargetRef.current) return;
    if (index !== focusedIndexRef.current) {
      focusedIndexRef.current = index;
      onFocusIndex(index);
    }
    const placed = isPlaced(placements[index]);
    // Focus restoration must not move paper the reader has placed at an edge.
    holdPlacementFocusRef.current = placed;
    if (!placed) centerOn(index);
  };

  const handleSelect = useCallback(
    (index: number, event: React.MouseEvent<HTMLAnchorElement>) => {
      const press = pointerSelectionRef.current;
      pointerSelectionRef.current = null;
      if (placementControls.consumeClick(index, event.detail)) {
        event.preventDefault();
        return;
      }
      if (
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      const fullyVisible =
        press && press.index === index && event.detail > 0
          ? press.fullyVisible
          : isCardFullyVisible(index);
      const placed = isPlaced(placements[index]);
      if (!fullyVisible && !placed) {
        event.preventDefault();
        moveTo(index);
        return;
      }

      if (items[index].kind === "article") {
        // Open as a sheet rather than navigating to the same article route.
        event.preventDefault();
        holdPlacementFocusRef.current = placed;
        stopNavigation();
        if (index !== focusedIndexRef.current) {
          focusedIndexRef.current = index;
          onFocusIndex(index);
        }
        if (document.activeElement !== event.currentTarget) {
          // Virtual activation must focus the origin without starting a rail move.
          pointerSelectionRef.current = { index, fullyVisible: true };
          try {
            event.currentTarget.focus({ preventScroll: true });
          } finally {
            pointerSelectionRef.current = null;
          }
        }
        onOpenArticle(items[index]);
      } else {
        moveTo(index);
      }
      // A fully visible About card follows its real link.
    },
    [
      isCardFullyVisible,
      items,
      moveTo,
      onFocusIndex,
      onOpenArticle,
      placementControls.consumeClick,
      placements,
      stopNavigation,
    ],
  );

  return (
    <div className="desk-rail-wrap" data-desk-entry={entrancePhase}>
      <motion.ul
        className="desk-rail"
        ref={railRef}
        aria-busy={opening || undefined}
        layoutScroll
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
        onPointerOver={handlePointerLighting}
        onPointerOut={handlePointerLighting}
        onTransitionRun={handleTransitionRun}
        onTransitionEnd={handleTransitionEnd}
        onTransitionCancel={handleTransitionEnd}
      >
        {items.map((item, index) => (
          <DeskCard
            key={item.href}
            item={item}
            index={index}
            lang={lang}
            focused={index === focusedIndex}
            placement={placements[index]}
            expanded={
              item.kind === "article" && cardLayoutId(item) === expandedLayoutId
            }
            onSelect={handleSelect}
            onPoseReady={registerPose}
            onLayoutAnimationStart={onLayoutAnimationStart}
            onLayoutAnimationComplete={handleLayoutAnimationComplete}
          />
        ))}
      </motion.ul>

      <div className="desk-rail-bottom">
        <div className="desk-rail-footer">
          <button
            type="button"
            className="desk-scroll-label"
            aria-label={t("desk.scrollLeft")}
            disabled={focusedIndex === 0}
            onClick={() => moveTo(focusedIndex - 1)}
          >
            ← <span>{t("desk.scrollLeft")}</span>
          </button>
          <span className="desk-rail-rule" aria-hidden="true" />
          <ol className="desk-dots">
            {items.map((item, index) => (
              <li key={item.href}>
                <button
                  type="button"
                  className="desk-dot"
                  data-active={index === focusedIndex ? "" : undefined}
                  aria-current={index === focusedIndex ? "true" : undefined}
                  aria-label={
                    item.kind === "article" ? item.title : t("nav.about")
                  }
                  onClick={() => moveTo(index)}
                />
              </li>
            ))}
          </ol>
          <span className="desk-rail-rule" aria-hidden="true" />
          <button
            type="button"
            className="desk-scroll-label"
            aria-label={t("desk.scrollRight")}
            disabled={focusedIndex === items.length - 1}
            onClick={() => moveTo(focusedIndex + 1)}
          >
            <span>{t("desk.scrollRight")}</span> →
          </button>
        </div>

        <p className="desk-hint">{t("desk.clickToRead")}</p>
        <p
          ref={distanceFeedbackRef}
          hidden
          role="status"
          data-desk-distance-record=""
          className="m-0 px-6 text-center font-sans text-sm text-desk-ink tabular-nums"
        />
      </div>
    </div>
  );
}

export default memo(DeskRail);
