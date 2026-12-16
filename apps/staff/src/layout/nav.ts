import { ChefHat, LayoutDashboard, type LucideIcon, Settings2, UserRound, UtensilsCrossed, Wallet } from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: readonly string[] | "all";
}

const ADMIN = ["ADMIN", "SUPER_ADMIN"] as const;

/** Voci della barra laterale per area (§6.3); ognuno vede solo le sue. */
export const NAV: readonly NavItem[] = [
  { to: "/oggi", label: "Oggi", icon: LayoutDashboard, roles: ADMIN },
  { to: "/tavoli", label: "Sala", icon: UtensilsCrossed, roles: ["WAITER", "RUNNER", "HOST", ...ADMIN] },
  { to: "/cucina", label: "Cucina e Pass", icon: ChefHat, roles: ["KITCHEN", "KITCHEN_ADMIN", "PASS", ...ADMIN] },
  { to: "/cassa", label: "Cassa", icon: Wallet, roles: ["CASHIER", ...ADMIN] },
  { to: "/gestione", label: "Gestione", icon: Settings2, roles: ADMIN },
  { to: "/profilo", label: "Il mio profilo", icon: UserRound, roles: "all" },
];

export function navFor(roles: readonly string[]): NavItem[] {
  return NAV.filter((n) => n.roles === "all" || n.roles.some((r) => roles.includes(r)));
}

/** Pagina iniziale per ruolo: la dashboard personale di §6.6. */
export function homeFor(roles: readonly string[]): string {
  if (roles.some((r) => r === "ADMIN" || r === "SUPER_ADMIN")) return "/oggi";
  if (roles.includes("CASHIER")) return "/cassa";
  if (roles.some((r) => r === "KITCHEN" || r === "KITCHEN_ADMIN" || r === "PASS")) return "/cucina";
  return "/tavoli";
}
