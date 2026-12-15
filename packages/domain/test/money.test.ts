import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  add,
  allocate,
  cashChange,
  cents,
  formatEuro,
  min,
  multiply,
  percentOf,
  splitEven,
  subtract,
  sum,
} from "../src/index.js";

const amount = fc.integer({ min: 0, max: 10_000_000 }).map(cents);

describe("money", () => {
  it("rejects non-integer cents", () => {
    expect(() => cents(1.5)).toThrow(RangeError);
    expect(() => multiply(cents(100), 1.5)).toThrow(RangeError);
  });

  it("does basic arithmetic", () => {
    expect(add(cents(150), cents(250))).toBe(400);
    expect(subtract(cents(150), cents(250))).toBe(-100);
    expect(sum([cents(1), cents(2), cents(3)])).toBe(6);
    expect(multiply(cents(350), 3)).toBe(1050);
    expect(min(cents(5), cents(3))).toBe(3);
  });

  it("rounds percentages half away from zero", () => {
    expect(percentOf(cents(1005), 1000)).toBe(101); // 100.5 → 101
    expect(percentOf(cents(1004), 1000)).toBe(100); // 100.4 → 100
    expect(percentOf(cents(-1005), 1000)).toBe(-101);
    expect(percentOf(cents(999), 10_000)).toBe(999);
    expect(() => percentOf(cents(100), 10_001)).toThrow(RangeError);
    expect(() => percentOf(cents(100), 1.5)).toThrow(RangeError);
  });

  it("splitEven always sums exactly and differs by at most one cent", () => {
    fc.assert(
      fc.property(amount, fc.integer({ min: 1, max: 50 }), (total, parts) => {
        const shares = splitEven(total, parts);
        expect(shares).toHaveLength(parts);
        expect(sum(shares)).toBe(total);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      }),
    );
    expect(splitEven(cents(1000), 3)).toEqual([334, 333, 333]);
    expect(() => splitEven(cents(100), 0)).toThrow(RangeError);
    expect(() => splitEven(cents(-100), 2)).toThrow(RangeError);
  });

  it("allocate always sums exactly and respects proportions within one cent", () => {
    fc.assert(
      fc.property(amount, fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 1, maxLength: 20 }), (total, weights) => {
        const shares = allocate(total, weights);
        expect(sum(shares)).toBe(total);
        const ws = weights.reduce((a, b) => a + b, 0);
        if (ws > 0) {
          shares.forEach((s, i) => {
            expect(Math.abs(s - (total * (weights[i] ?? 0)) / ws)).toBeLessThan(1);
          });
        }
      }),
    );
    expect(allocate(cents(100), [0, 0])).toEqual([50, 50]);
    expect(() => allocate(cents(100), [])).toThrow(RangeError);
    expect(() => allocate(cents(100), [-1])).toThrow(RangeError);
    expect(() => allocate(cents(-1), [1])).toThrow(RangeError);
    expect(() => allocate(cents(Number.MAX_SAFE_INTEGER), [2, 3])).toThrow(RangeError);
  });

  it("formats euro in Italian and computes change", () => {
    expect(formatEuro(cents(123456)).replace(/\s/g, " ")).toBe("1.234,56 €");
    expect(cashChange(cents(2000), cents(1350))).toBe(650);
    expect(cashChange(cents(1000), cents(1350))).toBeNull();
  });
});
