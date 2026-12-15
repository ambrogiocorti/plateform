import { cents } from "@plateform/domain";
import type { Catalog, Product, TableContext } from "../order/types.js";

/**
 * DEMO DATA, used only until the hub serves the real catalogue. The screen shows
 * a "Dati di prova" banner whenever this is in use.
 */
const p = (
  id: string,
  name: string,
  categoryId: string,
  price: number,
  extra: Partial<Product> = {},
): Product => ({
  id,
  name,
  categoryId,
  price: cents(price),
  allergens: [],
  variantGroups: [],
  removable: [],
  remaining: null,
  soldOut: false,
  course: 1,
  ...extra,
});

export const demoCatalog: Catalog = {
  categories: [
    { id: "antipasti", name: "Antipasti" },
    { id: "primi", name: "Primi" },
    { id: "secondi", name: "Secondi" },
    { id: "contorni", name: "Contorni" },
    { id: "dolci", name: "Dolci" },
    { id: "bevande", name: "Bevande" },
    { id: "vini", name: "Vini" },
  ],
  products: [
    p("tagliere", "Tagliere di salumi e formaggi", "antipasti", 800, { allergens: ["latte"] }),
    p("bruschette", "Bruschette al pomodoro", "antipasti", 450, { allergens: ["glutine"], removable: ["aglio"] }),
    p("lasagne", "Lasagne alla bolognese", "primi", 900, { course: 2, allergens: ["glutine", "latte", "uova"], remaining: 6 }),
    p("pizzoccheri", "Pizzoccheri della Valtellina", "primi", 950, { course: 2, allergens: ["glutine", "latte"], remaining: 40 }),
    p("risotto", "Risotto ai funghi porcini", "primi", 1000, { course: 2, allergens: ["latte"], soldOut: true, remaining: 0 }),
    p("pasta-bimbi", "Pasta al pomodoro (bambini)", "primi", 500, {
      course: 2,
      allergens: ["glutine"],
      variantGroups: [
        {
          id: "formato",
          name: "Formato",
          min: 1,
          max: 1,
          options: [
            { id: "penne", name: "Penne", surcharge: cents(0) },
            { id: "spaghetti", name: "Spaghetti", surcharge: cents(0) },
            { id: "senza-glutine", name: "Senza glutine", surcharge: cents(100) },
          ],
        },
        {
          id: "extra",
          name: "Aggiunte",
          min: 0,
          max: 2,
          options: [{ id: "parmigiano", name: "Parmigiano", surcharge: cents(50) }],
        },
      ],
    }),
    p("salamelle", "Salamella alla griglia", "secondi", 750, { course: 3 }),
    p("costine", "Costine di maiale", "secondi", 1100, { course: 3, remaining: 25 }),
    p("polenta-spezzatino", "Polenta e spezzatino", "secondi", 1200, { course: 3, remaining: 30 }),
    p("patatine", "Patatine fritte", "contorni", 350, { course: 3 }),
    p("insalata", "Insalata mista", "contorni", 350, { course: 3, removable: ["cipolla", "pomodoro"] }),
    p("torta", "Torta della nonna", "dolci", 400, { course: 4, allergens: ["glutine", "uova", "latte", "frutta a guscio"] }),
    p("tiramisu", "Tiramisù", "dolci", 450, { course: 4, allergens: ["glutine", "uova", "latte"], remaining: 8 }),
    p("acqua-nat", "Acqua naturale 0,5 l", "bevande", 100),
    p("acqua-friz", "Acqua frizzante 0,5 l", "bevande", 100),
    p("coca", "Coca-Cola lattina", "bevande", 250),
    p("birra", "Birra alla spina media", "bevande", 450, { allergens: ["glutine"] }),
    p("caffe", "Caffè", "bevande", 100, { course: 4 }),
    p("rosso", "Vino rosso della casa ½ l", "vini", 600, { allergens: ["solfiti"] }),
    p("bianco", "Vino bianco della casa ½ l", "vini", 600, { allergens: ["solfiti"] }),
  ],
};

export const demoTable: TableContext = {
  tableLabel: "Tavolo 12",
  billName: "Famiglia Rossi",
  covers: 4,
  courses: 4,
};
