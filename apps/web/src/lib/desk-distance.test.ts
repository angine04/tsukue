import { describe, expect, it } from "vitest";
import type {
  DeskLightCard,
  DeskLightGeometry,
} from "../components/desk/lighting/geometry";
import { offDeskDistance, parseDeskDistanceRecord } from "./desk-distance";

function card(x: number, angle = 0): DeskLightCard {
  return {
    index: 0,
    present: true,
    x,
    y: 300,
    lift: 0,
    width: 100,
    height: 200,
    a: Math.cos(angle),
    b: Math.sin(angle),
    c: -Math.sin(angle),
    d: Math.cos(angle),
  };
}
function scene(...cards: DeskLightCard[]): DeskLightGeometry {
  return {
    width: 1000,
    height: 600,
    railX: 0,
    railY: 300,
    focusedIndex: 0,
    cards,
  };
}

describe("off-desk distance", () => {
  it("does not qualify while any paper remains on or touches the screen", () => {
    expect(offDeskDistance(scene(card(1040), card(1800)))).toBe(0);
    expect(offDeskDistance(scene(card(1050), card(1800)))).toBe(0);
    expect(offDeskDistance(scene(card(-50), card(-800)))).toBe(0);
    expect(offDeskDistance(scene(card(-200), card(1200)))).toBe(0);
  });

  it("measures the nearest paper edge, symmetrically on either side", () => {
    expect(offDeskDistance(scene(card(1165.9), card(1800)))).toBe(115);
    expect(offDeskDistance(scene(card(-165.9), card(-800)))).toBe(115);
  });

  it("includes rotated corners rather than using the unrotated card width", () => {
    expect(offDeskDistance(scene(card(1090, Math.PI / 4)))).toBe(0);
    expect(offDeskDistance(scene(card(1120, Math.PI / 4)))).toBe(13);
    expect(offDeskDistance(scene(card(-120, -Math.PI / 4)))).toBe(13);
  });

  it("does not award a record for empty geometry or a card owned by a sheet", () => {
    expect(offDeskDistance(scene())).toBe(0);
    expect(
      offDeskDistance(scene(card(1400), { ...card(1800), present: false })),
    ).toBe(0);
    expect(offDeskDistance({ ...scene(card(1400)), width: 0 })).toBe(0);
  });
});

describe("stored distance records", () => {
  it("restores a positive whole-pixel record", () => {
    expect(parseDeskDistanceRecord("1234")).toBe(1234);
  });
  it.each([
    null,
    "",
    "0",
    "-8",
    "4.5",
    "Infinity",
    "NaN",
    "{}",
    "9007199254740992",
  ])("ignores an unusable stored record: %s", (value) => {
    expect(parseDeskDistanceRecord(value)).toBe(0);
  });
});
