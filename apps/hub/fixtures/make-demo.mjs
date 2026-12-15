// Generates fixtures/demo-snapshot.json (oratorio demo menu) with stable UUIDs.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const uuid = (name) => {
  const h = createHash("sha1").update("plateform-demo:" + name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const cat = (k, name) => ({ id: uuid("cat:" + k), name });
const categories = [
  cat("antipasti", "Antipasti"), cat("primi", "Primi"), cat("secondi", "Secondi"),
  cat("contorni", "Contorni"), cat("dolci", "Dolci"), cat("bevande", "Bevande"), cat("vini", "Vini"),
];
const c = (k) => uuid("cat:" + k);
const p = (k, name, catKey, price, extra = {}) => ({
  id: uuid("prod:" + k), name, categoryId: c(catKey), price, allergens: [], variantGroups: [], removable: [],
  course: 1, portions: null, ...extra,
});
const products = [
  p("tagliere", "Tagliere di salumi e formaggi", "antipasti", 800, { allergens: ["latte"] }),
  p("bruschette", "Bruschette al pomodoro", "antipasti", 450, { allergens: ["glutine"], removable: ["aglio"] }),
  p("lasagne", "Lasagne alla bolognese", "primi", 900, { course: 2, allergens: ["glutine", "latte", "uova"], portions: 6 }),
  p("pizzoccheri", "Pizzoccheri della Valtellina", "primi", 950, { course: 2, allergens: ["glutine", "latte"], portions: 40 }),
  p("pasta-bimbi", "Pasta al pomodoro (bambini)", "primi", 500, {
    course: 2, allergens: ["glutine"],
    variantGroups: [
      { id: uuid("vg:formato"), name: "Formato", min: 1, max: 1, options: [
        { id: uuid("vo:penne"), name: "Penne", surcharge: 0 },
        { id: uuid("vo:spaghetti"), name: "Spaghetti", surcharge: 0 },
        { id: uuid("vo:sg"), name: "Senza glutine", surcharge: 100 },
      ] },
    ],
  }),
  p("salamelle", "Salamella alla griglia", "secondi", 750, { course: 3 }),
  p("costine", "Costine di maiale", "secondi", 1100, { course: 3, portions: 25 }),
  p("patatine", "Patatine fritte", "contorni", 350, { course: 3 }),
  p("tiramisu", "Tiramisù", "dolci", 450, { course: 4, allergens: ["glutine", "uova", "latte"], portions: 8 }),
  p("acqua", "Acqua naturale 0,5 l", "bevande", 100),
  p("coca", "Coca-Cola lattina", "bevande", 250),
  p("rosso", "Vino rosso della casa ½ l", "vini", 600, { allergens: ["solfiti"] }),
];
const user = (k, name, roles) => ({ id: uuid("user:" + k), name, roles });
const users = [
  user("admin", "Ambrogio", ["ADMIN"]),
  user("w1", "Giulia (cameriera)", ["WAITER"]),
  user("w2", "Marco (cameriere)", ["WAITER"]),
  user("k1", "Cucina", ["KITCHEN"]),
  user("c1", "Cassa 1", ["CASHIER"]),
  user("c2", "Cassa 2", ["CASHIER"]),
];
const tables = Array.from({ length: 12 }, (_, i) => ({
  id: uuid("table:" + (i + 1)), label: `Tavolo ${i + 1}`, seats: 8,
  assignedWaiterIds: [i < 6 ? users[1].id : users[2].id],
}));
const ALL = ["COURSES","PASS","QR_ORDERING","QR_BILL_REQUEST","RESERVATIONS","TAKEAWAY","COUNTER_PICKUP","TABLE_SERVICE","TIPS","CARD_AND_SATISPAY","INVENTORY","RECIPES","HACCP","SHIFTS","TIME_CLOCK","REVIEWS","PRINT_KITCHEN_TICKET","PRINT_PRE_BILL","PRINT_RECEIPT","PRINT_PICKUP_NUMBER","PRINT_DAY_CLOSE"];
const snapshot = {
  version: 1, venueName: "Oratorio (demo)", licensedModules: ALL,
  enabledModules: ["COURSES","COUNTER_PICKUP","TABLE_SERVICE","CARD_AND_SATISPAY","PRINT_KITCHEN_TICKET","PRINT_PRE_BILL","PRINT_RECEIPT","PRINT_PICKUP_NUMBER","PRINT_DAY_CLOSE"],
  courses: 4, categories, products, tables, users,
};
writeFileSync(new URL("./demo-snapshot.json", import.meta.url), JSON.stringify(snapshot, null, 2) + "\n");
