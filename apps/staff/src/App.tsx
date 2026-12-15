import { OrderScreen } from "./order/OrderScreen.js";
import { demoCatalog, demoTable } from "./demo/catalog.js";

/**
 * Until the hub exists (next PR) the app runs on demo data, clearly flagged.
 */
export function App() {
  return <OrderScreen catalog={demoCatalog} table={demoTable} demo />;
}
