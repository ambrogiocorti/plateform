import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useParams } from "react-router";
import { AccessScreen } from "./auth/AccessScreen.js";
import { AuthProvider, useAuth } from "./auth/AuthProvider.js";
import { HubProvider } from "./hub/HubProvider.js";
import { AppShell } from "./layout/AppShell.js";
import { homeFor } from "./layout/nav.js";
import { registerNavigate } from "./lib/route.js";
import { Devices } from "./screens/admin/Devices.js";
import { Manage } from "./screens/admin/Manage.js";
import { Today } from "./screens/admin/Today.js";
import { BillScreen } from "./screens/BillScreen.js";
import { CashDesk } from "./screens/cash/CashDesk.js";
import { DesignGallery } from "./screens/DesignGallery.js";
import { Kitchen } from "./screens/Kitchen.js";
import { Profile } from "./screens/Profile.js";
import { Tables } from "./screens/Tables.js";
import { TableScreen } from "./screens/TableScreen.js";

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: true, staleTime: 10_000 } },
});

function NavigateBridge() {
  const navigate = useNavigate();
  useEffect(() => registerNavigate((to) => void navigate(to)), [navigate]);
  return null;
}

function TableRoute() {
  const { id = "" } = useParams();
  return <TableScreen tableId={id} />;
}
function BillRoute() {
  const { id = "" } = useParams();
  return <BillScreen billId={id} />;
}

function Signed() {
  const { session, switchOperator } = useAuth();
  const home = homeFor(session.user.roles);
  return (
    <HubProvider user={session.user} onLogout={() => void switchOperator()}>
      <Routes>
        <Route path="/cucina" element={<Kitchen />} />
        <Route element={<AppShell />}>
          <Route path="/oggi" element={<Today />} />
          <Route path="/tavoli" element={<Tables />} />
          <Route path="/tavolo/:id" element={<TableRoute />} />
          <Route path="/conto/:id" element={<BillRoute />} />
          <Route path="/cassa/*" element={<CashDesk />} />
          <Route path="/gestione" element={<Manage />} />
          <Route path="/gestione/dispositivi" element={<Devices />} />
          <Route path="/profilo" element={<Profile />} />
        </Route>
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
    </HubProvider>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <NavigateBridge />
        <Routes>
          {/* Galleria dei componenti (storie visive del design system), senza accesso. */}
          <Route path="/design" element={<DesignGallery />} />
          <Route
            path="*"
            element={
              <AuthProvider gate={(g) => <AccessScreen g={g} />}>
                <Signed />
              </AuthProvider>
            }
          />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
