import { describe, expect, it } from "vitest";
import { groupOverlappingMarkers, layoutSpiderMarkers, type MarkerBox } from "./markerOverlap";

const box = (id: string, x: number, y = 300, width = 50): MarkerBox => ({ id, x, y, width, height: 80 });

describe("screen-space station overlap", () => {
  it("groups identical coordinates and transitive overlaps but preserves isolated stations", () => {
    const groups = groupOverlappingMarkers([box("a", 100), box("b", 100), box("c", 155), box("d", 210), box("e", 600)]);
    expect(groups.map((group) => group.map(({ id }) => id))).toEqual([["a", "b", "c", "d"]]);
  });
  it("uses pin height and variable price widths, not only geographic distance", () => {
    expect(groupOverlappingMarkers([box("a", 100), box("b", 100, 390)])).toHaveLength(0);
    expect(groupOverlappingMarkers([box("a", 100, 300, 120), box("b", 185, 300, 60)])).toHaveLength(1);
  });
  it.each([2, 3, 4, 5, 6, 7, 8, 30])("keeps %i stations accessible with no collisions inside the available viewport", (count) => {
    const boxes = Array.from({ length: count }, (_, i) => box(`${i}`, 15, 20, 90));
    for (const bounds of [
      { left: 736, right: 1408, top: 230, bottom: 720 },
      { left: 32, right: 358, top: 230, bottom: 664 },
    ]) {
      const first = layoutSpiderMarkers(boxes, bounds);
      const seen = new Set<string>();
      for (let page = 0; page < first.pages; page++) {
        const result = layoutSpiderMarkers(boxes, bounds, page);
        expect(groupOverlappingMarkers(result.positions)).toHaveLength(0);
        for (const p of result.positions) {
          expect(p.x - p.width / 2).toBeGreaterThanOrEqual(bounds.left - 0.001);
          expect(p.x + p.width / 2).toBeLessThanOrEqual(bounds.right + 0.001);
          expect(p.y - p.height).toBeGreaterThanOrEqual(bounds.top - 0.001);
          expect(p.y).toBeLessThanOrEqual(bounds.bottom + 0.001);
          seen.add(p.id);
        }
      }
      expect(seen.size).toBe(count);
    }
  });
});
