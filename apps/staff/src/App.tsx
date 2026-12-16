import { useCallback, useState } from "react";
import { HubProvider } from "./hub/HubProvider.js";
import { go, useRoute } from "./lib/route.js";
import { BillScreen } from "./screens/BillScreen.js";
import { DevLogin, type DevUser } from "./screens/DevLogin.js";
import { CashDesk } from "./screens/cash/CashDesk.js";
import { Kitchen } from "./screens/Kitchen.js";
import { Tables } from "./screens/Tables.js";
import { TableScreen } from "./screens/TableScreen.js";

const USER_KEY = "plateform.devUser";

function Routes({ user }: { user: DevUser }) {
  const [page, id] = useRoute();
  const kitchenUser = user.roles.some((r) => r === "KITCHEN" || r === "KITCHEN_ADMIN");
  const cashUser = user.roles.includes("CASHIER");
  if (page === "cucina" || (!page && kitchenUser)) return <Kitchen />;
  if (page === "cassa" || (!page && cashUser)) return <CashDesk />;
  if (page === "tavolo" && id) return <TableScreen tableId={id} />;
  if (page === "conto" && id) return <BillScreen billId={id} />;
  return <Tables />;
}

export function App() {
  const [user, setUser] = useState<DevUser | null>(() => {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as DevUser) : null;
  });
  const logout = useCallback(() => {
    localStorage.removeItem(USER_KEY);
    setUser(null);
    go("");
  }, []);

  if (!user) {
    return (
      <DevLogin
        onPick={(u) => {
          localStorage.setItem(USER_KEY, JSON.stringify(u));
          setUser(u);
        }}
      />
    );
  }
  return (
    <HubProvider user={user} onLogout={logout}>
      <Routes user={user} />
    </HubProvider>
  );
}
