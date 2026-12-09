import { describe, expect, it, vi } from "vitest";
import { isInFrenchTerritory, locatePdc, parseCoordinates } from "./french-territory";

vi.mock("server-only", () => ({}));

describe("isInFrenchTerritory", () => {
  it.each([
    ["Paris", 2.35, 48.86], ["Brest", -4.49, 48.39], ["Strasbourg", 7.75, 48.58], ["Ajaccio", 8.74, 41.92],
    ["Pointe-à-Pitre", -61.53, 16.24], ["Fort-de-France", -61.06, 14.61], ["Cayenne", -52.33, 4.93],
    ["Saint-Denis de La Réunion", 55.45, -20.88], ["Mamoudzou", 45.23, -12.78],
    ["Saint-Pierre-et-Miquelon", -56.2, 46.8], ["Saint-Barthélemy", -62.833, 17.906], ["Saint-Martin", -63.05, 18.08],
    ["Tahiti", -149.5, -17.65], ["Nouméa", 166.45, -22.27], ["Wallis", -176.2, -13.28], ["Kerguelen", 69.5, -49.3],
  ])("keeps %s", (_, longitude, latitude) => {
    expect(isInFrenchTerritory(longitude, latitude)).toBe(true);
  });

  it.each([
    ["London", -0.12, 51.5], ["Brussels", 4.35, 50.85], ["Geneva", 6.14, 46.2], ["Monaco", 7.425, 43.738],
    ["Andorra", 1.52, 42.51], ["Madrid", -3.7, 40.4], ["Rome", 12.5, 41.9], ["Jersey", -2.13, 49.21],
    ["Sint Maarten (Dutch side)", -63.05, 18.025], ["Paramaribo", -55.2, 5.8], ["Port Louis", 57.49, -20.16],
    ["Bay of Biscay", -4, 46], ["Null Island", 0, 0],
    // Guadeloupe with latitude and longitude swapped, as some publishers send it.
    ["swapped Guadeloupe", 16.24, -61.53],
  ])("rejects %s", (_, longitude, latitude) => {
    expect(isInFrenchTerritory(longitude, latitude)).toBe(false);
  });
});

describe("parseCoordinates", () => {
  it("reads numbers and numeric strings as [longitude, latitude]", () => {
    expect(parseCoordinates("[2.35, 48.86]")).toEqual([2.35, 48.86]);
    expect(parseCoordinates('["2.35","48.86"]')).toEqual([2.35, 48.86]);
  });

  it.each(["", "bad", "null", "[2]", "[2,48,1]", "[null,48]", "[false,48]", "[{},48]", '[" ",48]', "[181,48]", "[2,91]"])(
    "rejects %j",
    (value) => expect(parseCoordinates(value)).toBeNull(),
  );
});

describe("locatePdc", () => {
  it("tells apart inside, outside and invalid locations", () => {
    expect(locatePdc("[2.35,48.86]")).toBe("inside");
    expect(locatePdc("[48.86,2.35]")).toBe("outside");
    expect(locatePdc("[2.35]")).toBe("invalid");
  });
});
