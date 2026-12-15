import { describe, expect, it } from "vitest";
import { demoCatalog } from "../src/demo/catalog.js";
import {
  addToCart,
  byCourse,
  cartCount,
  cartTotal,
  emptyCart,
  isOneTap,
  moveToCourse,
  quantityOf,
  setQuantity,
  variantError,
} from "../src/order/cart.js";

const product = (id: string) => {
  const p = demoCatalog.products.find((x) => x.id === id);
  if (!p) throw new Error(id);
  return p;
};

describe("cart", () => {
  it("repeated taps increment the same line", () => {
    let cart = emptyCart;
    for (let i = 0; i < 3; i++) cart = addToCart(cart, product("lasagne"), 2);
    expect(cart.lines).toHaveLength(1);
    expect(quantityOf(cart, "lasagne")).toBe(3);
    expect(cartTotal(cart)).toBe(2700);
  });

  it("different customisation or course = different line", () => {
    let cart = addToCart(emptyCart, product("insalata"), 3);
    cart = addToCart(cart, product("insalata"), 3, { variantIds: [], removed: ["cipolla"], note: "" });
    cart = addToCart(cart, product("insalata"), 1);
    expect(cart.lines).toHaveLength(3);
    expect(byCourse(cart).map((g) => g.course)).toEqual([1, 3]);
  });

  it("prices variants with surcharge", () => {
    const pasta = product("pasta-bimbi");
    expect(isOneTap(pasta)).toBe(false);
    expect(variantError(pasta, [])).toContain("Formato");
    expect(variantError(pasta, ["penne", "spaghetti"])).toContain("Massimo");
    expect(variantError(pasta, ["senza-glutine"])).toBeNull();
    const cart = addToCart(emptyCart, pasta, 2, { variantIds: ["senza-glutine", "parmigiano"], removed: [], note: " " }, 2);
    expect(cart.lines[0]?.unitPrice).toBe(650);
    expect(cart.lines[0]?.variantNames).toEqual(["Senza glutine", "Parmigiano"]);
    expect(cartTotal(cart)).toBe(1300);
  });

  it("changes quantity, removes at zero, moves and merges courses", () => {
    let cart = addToCart(emptyCart, product("caffe"), 4);
    cart = addToCart(cart, product("caffe"), 3);
    const [first, second] = cart.lines;
    if (!first || !second) throw new Error("lines");
    cart = setQuantity(cart, first.key, 5);
    expect(cartCount(cart)).toBe(6);
    cart = moveToCourse(cart, second.key, 4);
    expect(cart.lines).toHaveLength(1);
    expect(quantityOf(cart, "caffe")).toBe(6);
    const only = cart.lines[0];
    if (!only) throw new Error("line");
    expect(moveToCourse(cart, only.key, 4)).toBe(cart);
    cart = moveToCourse(cart, only.key, 1);
    expect(cart.lines[0]?.course).toBe(1);
    cart = setQuantity(cart, cart.lines[0]?.key ?? "", 0);
    expect(cart.lines).toHaveLength(0);
  });
});
