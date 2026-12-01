import { animate, motion, useMotionValue } from "framer-motion";
import { memo, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../../hooks/useI18n";
import { cardLayoutId, type DeskItem } from "../../lib/cards";
import NameCard from "./NameCard";
import type { DeskPlacement } from "./useDeskPlacement";
export interface DeskCardPoseBinding {
  measure: () => void;
  update: (distance: number) => void;
  enter: (
    offset: number,
    delay: number,
    onFrame: () => void,
    onComplete: () => void,
  ) => () => void;
}

function cssNumber(style: CSSStyleDeclaration, name: string, fallback: number) {
  const value = Number.parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
}

interface DeskCardProps {
  item: DeskItem;
  index: number;
  lang: string;
  focused: boolean;
  placement: DeskPlacement;
  /** True while this card's article is the open sheet. */
  expanded: boolean;
  onSelect: (index: number, event: React.MouseEvent<HTMLAnchorElement>) => void;
  onPoseReady: (index: number, binding: DeskCardPoseBinding | null) => void;
  onLayoutAnimationStart?: () => void;
  onLayoutAnimationComplete?: () => void;
}

/**
 * A card in the rail.
 *
 * CSS supplies the static/no-JS pose. Numeric rotation and scale let Motion
 * untransform shared-layout snapshots. Translation uses the independent CSS
 * translate property: projection measures that position directly, instead of
 * adding Motion x/y again to the returning card during the shared transition.
 * These MotionValues never pass through React state on scroll.
 *
 * Memoised, and deliberately not given the card's distance from the focus:
 * passing that made every card re-render on every focus change during a scroll.
 * Depth order is applied to the slot by the rail instead.
 *
 * The card leaves the document while its sheet is open. That is not a
 * rendering nicety: Framer's shared-layout animation promotes the arriving
 * element over the departing one only when the departing one unmounts, so a
 * card that stayed put would leave the sheet with no box to grow out of and it
 * would simply appear at full size. The slot stays behind to hold the
 * footprint, or the rail would reflow under the reader as the sheet opens.
 */
function DeskCard({
  item,
  index,
  lang,
  focused,
  placement,
  expanded,
  onSelect,
  onPoseReady,
  onLayoutAnimationStart,
  onLayoutAnimationComplete,
}: DeskCardProps) {
  const { t } = useI18n(lang);
  const cardRef = useRef<HTMLAnchorElement>(null);
  const [enhanced, setEnhanced] = useState(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useMotionValue(item.rotation);
  const scale = useMotionValue(1);
  const flight = useMotionValue(1);

  useLayoutEffect(() => {
    const card = cardRef.current;
    const slot = card?.parentElement;
    if (!card || !slot) return;

    let depth = 30;
    let bank = -3;
    let falloff = 0.04;
    let damping = 1;
    let overlap = 0;
    let baseX = 0;
    let baseY = 0;
    let baseRotate = item.rotation;
    let flightWidth = 0;
    let flightFrame: (() => void) | undefined;
    let finishFlight: (() => void) | undefined;
    const syncX = () =>
      x.set(baseX + placement.x.get() + flightWidth * (1 - flight.get()));
    const syncY = () => {
      const progress = flight.get();
      y.set(baseY + placement.y.get() - (52 + 88 * progress) * (1 - progress));
    };
    const syncRotate = () =>
      rotate.set(baseRotate - (index % 2 === 0 ? 12 : 8) * (1 - flight.get()));
    const syncFlight = () => {
      syncX();
      syncY();
      syncRotate();
      card.style.setProperty(
        "--card-flight-lift",
        String(18 * (1 - flight.get())),
      );
      flightFrame?.();
    };
    // Entry cancellation must settle the DOM before the same pointer event
    // measures drag bounds or snapshots a shared-layout origin.
    const renderNow = () => {
      card.style.setProperty("--card-x", String(x.get()));
      card.style.setProperty("--card-y", String(y.get()));
      card.style.transform = `rotate(${rotate.get()}deg) scale(${scale.get()})`;
    };
    const unsubscribeFlight = flight.on("change", syncFlight);
    const unsubscribeX = placement.x.on("change", syncX);
    const unsubscribeY = placement.y.on("change", syncY);
    const binding: DeskCardPoseBinding = {
      measure() {
        const style = getComputedStyle(card);
        depth = cssNumber(style, "--arc-depth", 30);
        bank = cssNumber(style, "--bank-spread", -3);
        falloff = cssNumber(style, "--arc-falloff", 0.04);
        damping = cssNumber(style, "--rotation-damping", 1);
        overlap = -2 * Number.parseFloat(getComputedStyle(slot).marginLeft);
        placement.fan = overlap * 2;
      },
      update(distance) {
        const squared = distance * distance;
        baseX = overlap * 2 * Math.max(-1, Math.min(1, distance * 3));
        baseY = depth * squared;
        syncX();
        syncY();
        baseRotate = item.rotation * damping + bank * distance;
        syncRotate();
        scale.set(1 - falloff * squared);
      },
      enter(offset, delay, onFrame, onComplete) {
        finishFlight?.();
        flightWidth = offset;
        flightFrame = onFrame;
        flight.set(0);
        renderNow();
        const animation = animate(flight, 1, {
          delay,
          duration: 0.68,
          ease: [0.22, 1, 0.36, 1],
          onComplete,
        });
        let finished = false;
        finishFlight = () => {
          if (finished) return;
          finished = true;
          animation.stop();
          flightFrame = undefined;
          flightWidth = 0;
          flight.set(1);
          syncFlight();
          renderNow();
        };
        return finishFlight;
      },
    };
    binding.measure();
    binding.update(cssNumber(getComputedStyle(slot), "--rail-x", 0));
    onPoseReady(index, binding);
    setEnhanced(true);
    return () => {
      finishFlight?.();
      unsubscribeFlight();
      unsubscribeX();
      unsubscribeY();
      onPoseReady(index, null);
    };
  }, [
    index,
    item.rotation,
    onPoseReady,
    placement,
    x,
    y,
    rotate,
    scale,
    expanded,
    flight,
  ]);

  return (
    <li
      className="desk-slot"
      data-slot={index}
      data-variant={item.kind === "article" ? item.variant : "name-card"}
      data-expanded={expanded ? "" : undefined}
    >
      {expanded ? null : (
        <motion.a
          ref={cardRef}
          href={item.href}
          draggable={false}
          aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown"
          className="desk-card"
          data-kind={item.kind}
          data-color={item.kind === "article" ? item.color : "warm-paper"}
          data-variant={item.kind === "article" ? item.variant : "name-card"}
          data-focused={focused ? "" : undefined}
          aria-current={focused ? "true" : undefined}
          layoutId={item.kind === "article" ? cardLayoutId(item) : undefined}
          // Flight and rail poses already own their transforms. Measuring
          // hydration/focus renders would start a second, competing animation.
          layoutDependency={expanded}
          onClick={(event) => onSelect(index, event)}
          onLayoutAnimationStart={onLayoutAnimationStart}
          onLayoutAnimationComplete={onLayoutAnimationComplete}
          style={
            {
              "--card-rotation": `${item.rotation}deg`,
              ...(enhanced
                ? { "--card-x": x, "--card-y": y, rotate, scale }
                : {}),
            } as React.ComponentProps<typeof motion.a>["style"]
          }
        >
          {item.kind === "article" ? (
            <>
              <span className="desk-card-eyebrow">{item.eyebrow}</span>
              <h2 className="desk-card-title">{item.title}</h2>
              <p className="desk-card-description">{item.description}</p>
              <span className="desk-card-date">{item.dateLabel}</span>
            </>
          ) : (
            <>
              <span className="desk-card-eyebrow">
                {t("nav.about").toUpperCase()}
              </span>
              <NameCard name={item.name} role={item.role} />
            </>
          )}
        </motion.a>
      )}
    </li>
  );
}

export default memo(DeskCard);
