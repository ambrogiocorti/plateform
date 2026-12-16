import { useLocation } from "react-router";

/**
 * Navigazione condivisa dalle schermate. Il router (React Router) registra qui la
 * sua funzione: le schermate chiamano go("cassa/conti") senza dipendere dal router.
 */
let navigateRef: ((to: string) => void) | null = null;

export function registerNavigate(fn: (to: string) => void) {
  navigateRef = fn;
}

export function go(path: string) {
  const to = `/${path.replace(/^\//, "")}`;
  if (navigateRef) navigateRef(to);
  else window.history.pushState(null, "", to);
}

/** Parti del percorso corrente: "/cassa/conto/abc" → ["cassa", "conto", "abc"]. */
export function useRoute(): string[] {
  const { pathname } = useLocation();
  return pathname.split("/").filter(Boolean);
}
