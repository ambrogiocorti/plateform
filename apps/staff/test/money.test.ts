import { describe, expect, it } from "vitest";
import { parseEuro, quickCash } from "../src/lib/money.js";

describe("euro input", () => {
  it("parses Italian and plain formats", () => {
    expect(parseEuro("12")).toBe(1200);
    expect(parseEuro("12,5")).toBe(1250);
    expect(parseEuro("12,05")).toBe(1205);
    expect(parseEuro("12.50")).toBe(1250);
    expect(parseEuro("€ 1.234,56")).toBe(123456);
    expect(parseEuro("")).toBeNull();
    expect(parseEuro("12,345")).toBeNull();
    expect(parseEuro("abc")).toBeNull();
  });
  it("suggests quick cash amounts", () => {
    expect(quickCash(1350 as never)).toEqual([1350, 1500, 2000, 5000]);
    expect(quickCash(2000 as never)).toEqual([2000, 5000, 10000]);
  });
});
