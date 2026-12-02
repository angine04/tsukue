import type { DeskLightGeometry } from "../components/desk/lighting/geometry";

export const DESK_DISTANCE_RECORD_KEY = "tsukue:desk-distance-record:v1";

/** Gap beyond the viewport only after every rotated card has left it. */
export function offDeskDistance(geometry: DeskLightGeometry): number {
  if (geometry.width <= 0 || geometry.cards.length === 0) return 0;
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  for (const card of geometry.cards) {
    // A card temporarily owned by a sheet must not make a shorter rail qualify.
    if (!card.present) return 0;
    const halfWidth =
      (Math.abs(card.a) * card.width + Math.abs(card.c) * card.height) / 2;
    left = Math.min(left, card.x - halfWidth);
    right = Math.max(right, card.x + halfWidth);
  }
  const distance = Math.floor(Math.max(0, left - geometry.width, -right));
  return Number.isSafeInteger(distance) ? distance : 0;
}

export function parseDeskDistanceRecord(value: string | null): number {
  const distance = Number(value);
  return Number.isSafeInteger(distance) && distance > 0 ? distance : 0;
}
