import type { DeskRailGeometryListener } from "../DeskRail";

export interface DeskLightCard {
  index: number;
  present: boolean;
  x: number;
  y: number;
  /** Hover/entrance height, independent of planar position on the desk. */
  lift: number;
  width: number;
  height: number;
  a: number;
  b: number;
  c: number;
  d: number;
}
export interface DeskLightGeometry {
  width: number;
  height: number;
  railX: number;
  railY: number;
  focusedIndex: number;
  cards: DeskLightCard[];
}
export const DESK_GEOMETRY_EVENT = "desk:lighting-geometry";

export interface DeskLightingGeometryBinding {
  update: DeskRailGeometryListener;
  geometry: DeskLightGeometry;
}

export function createDeskLightingGeometry(
  stage: HTMLElement,
  cardCount: number,
): DeskLightingGeometryBinding {
  const slots = Array.from({ length: cardCount }, (_, index) =>
    stage.querySelector<HTMLElement>(`.desk-rail > [data-slot="${index}"]`),
  );
  const entries = slots.map((slot) => ({
    slot,
    card: null as HTMLElement | null,
    style: null as CSSStyleDeclaration | null,
    matrix: new DOMMatrix(),
  }));
  const geometry: DeskLightGeometry = {
    width: 0,
    height: 0,
    railX: 0,
    railY: 0,
    focusedIndex: 0,
    cards: Array.from({ length: cardCount }, (_, index) => ({
      index,
      present: false,
      x: 0,
      y: 0,
      lift: 0,
      width: 0,
      height: 0,
      a: 1,
      b: 0,
      c: 0,
      d: 1,
    })),
  };
  let dirty = true;
  const event = new Event(DESK_GEOMETRY_EVENT);

  return {
    geometry,
    update(rail, centres, nearest, layoutChanged) {
      if (layoutChanged) {
        dirty = true;
        return;
      }
      const edgeX =
        Number.parseFloat(rail.style.getPropertyValue("--rail-edge-x")) || 0;
      if (dirty) {
        const bounds = stage.getBoundingClientRect();
        if (bounds.width === 0 || bounds.height === 0) return;
        const railBounds = rail.getBoundingClientRect();
        geometry.width = bounds.width;
        geometry.height = bounds.height;
        // Cache the unshifted layout; the current rebound is added per frame.
        geometry.railX = railBounds.left - bounds.left - edgeX;
        geometry.railY = railBounds.top - bounds.top + railBounds.height / 2;
        for (let index = 0; index < entries.length; index += 1) {
          const entry = entries[index];
          const nextCard =
            entry.slot?.querySelector<HTMLElement>(".desk-card") ?? null;
          entry.card = nextCard?.isConnected ? nextCard : null;
          entry.style = entry.card ? getComputedStyle(entry.card) : null;
          const measurement = geometry.cards[index];
          measurement.present = !!entry.card;
          if (entry.card) {
            measurement.width = entry.card.offsetWidth;
            measurement.height = entry.card.offsetHeight;
          }
        }
        dirty = false;
      }

      geometry.focusedIndex = nearest;
      for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index];
        const card = geometry.cards[index];
        if (
          !entry.card?.isConnected ||
          !entry.style ||
          Number.isNaN(centres[index])
        ) {
          card.present = false;
          continue;
        }
        if (entry.style.transform === "none") {
          entry.matrix.setMatrixValue("matrix(1,0,0,1,0,0)");
        } else {
          entry.matrix.setMatrixValue(entry.style.transform);
        }
        const matrix = entry.matrix;
        const translateX =
          Number.parseFloat(entry.style.getPropertyValue("--card-x")) || 0;
        const translateY =
          Number.parseFloat(entry.style.getPropertyValue("--card-y")) || 0;
        const hoverY =
          Number.parseFloat(entry.style.getPropertyValue("--card-hover-y")) ||
          0;
        card.x =
          geometry.railX +
          edgeX +
          centres[index] -
          rail.scrollLeft +
          matrix.e +
          translateX;
        card.y = geometry.railY + matrix.f + translateY + hoverY;
        const flightLift =
          Number.parseFloat(
            entry.style.getPropertyValue("--card-flight-lift"),
          ) || 0;
        card.lift = Math.max(0, -hoverY) + Math.max(0, flightLift);
        card.a = matrix.a;
        card.b = matrix.b;
        card.c = matrix.c;
        card.d = matrix.d;
      }
      stage.dispatchEvent(event);
    },
  };
}
