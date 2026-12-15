import { useMemo } from "react";
import { toCatalog } from "../hub/catalog.js";
import { useHub } from "../hub/HubProvider.js";
import { shortHash } from "../hub/ids.js";
import { go } from "../lib/route.js";
import { OrderScreen } from "../order/OrderScreen.js";
import { Shell } from "./Shell.js";

export function BillScreen({ billId }: { billId: string }) {
  const { snapshot, send, connected } = useHub();
  const bill = snapshot?.bills.find((b) => b.id === billId);
  const catalog = useMemo(
    () => (snapshot?.config ? toCatalog(snapshot.config, snapshot.counters) : null),
    [snapshot?.config, snapshot?.counters],
  );
  if (!snapshot?.config || !bill || !catalog) return <Shell title="Conto" onBack={() => go("tavoli")}>Caricamento…</Shell>;
  const table = snapshot.config.tables.find((t) => t.id === bill.tableId);
  const items = snapshot.items.filter((i) => i.billId === billId && i.status !== "CANCELLED");
  const held = new Map<number, number>();
  for (const i of items) if (i.status === "HELD") held.set(i.course, (held.get(i.course) ?? 0) + i.quantity);
  const back = () => go(table ? `tavolo/${table.id}` : "tavoli");

  return (
    <OrderScreen
      catalog={catalog}
      table={{ tableLabel: table?.label ?? "Banco", billName: bill.name, covers: bill.covers, courses: snapshot.config.courses }}
      connection={{ hub: connected, internet: true, pending: 0 }}
      onBack={back}
      sentCount={items.filter((i) => i.status !== "HELD").reduce((n, i) => n + i.quantity, 0)}
      heldCourses={[...held.entries()].sort((a, b) => a[0] - b[0]).map(([course, count]) => ({ course, count }))}
      onFire={async (course) => {
        const r = await send("course.fire", { billId, course });
        return r.ok ? null : r.error.message;
      }}
      onSend={async (cart) => {
        // Same cart → same key: re-sending after an uncertain network error never duplicates the order.
        const key = `order:${shortHash(cart.lines.map((l) => `${l.itemId}x${l.quantity}@${l.course}`).join(","))}`;
        const r = await send("order.send", {
          billId,
          lines: cart.lines.map((l) => ({
            itemId: l.itemId,
            productId: l.productId,
            quantity: l.quantity,
            course: l.course,
            variantIds: l.variantIds,
            removed: l.removed,
            ...(l.note ? { note: l.note } : {}),
          })),
        }, undefined, key);
        return r.ok ? null : r.error.message;
      }}
    />
  );
}
