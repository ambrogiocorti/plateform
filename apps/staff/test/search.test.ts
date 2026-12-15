import { describe, expect, it } from "vitest";
import { demoCatalog } from "../src/demo/catalog.js";
import { normalize, searchProducts } from "../src/lib/search.js";

const names = (q: string) => searchProducts(demoCatalog.products, q).map((p) => p.name);

describe("product search", () => {
  it("finds «lasa» → Lasagne", () => {
    expect(names("lasa")[0]).toBe("Lasagne alla bolognese");
  });
  it("ignores accents and case", () => {
    expect(normalize("  TiRaMiSÙ  ")).toBe("tiramisu");
    expect(names("tiramisu")).toEqual(["Tiramisù"]);
    expect(names("caffe")).toEqual(["Caffè"]);
  });
  it("matches word starts, all terms, start-of-name first", () => {
    expect(names("acqua friz")).toEqual(["Acqua frizzante 0,5 l"]);
    expect(names("vino")).toEqual(["Vino bianco della casa ½ l", "Vino rosso della casa ½ l"]);
    expect(names("rosso")).toEqual(["Vino rosso della casa ½ l"]);
    expect(names("agna")).toEqual([]);
  });
  it("returns everything for an empty query", () => {
    expect(names("  ")).toHaveLength(demoCatalog.products.length);
  });
});
