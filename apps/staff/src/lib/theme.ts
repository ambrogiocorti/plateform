import { useEffect, useState } from "react";

type Theme = "light" | "dark";
const KEY = "plateform.theme";

export function applyStoredTheme() {
  document.documentElement.dataset.theme = (localStorage.getItem(KEY) as Theme | null) ?? "light";
}

/** Tema chiaro/scuro scelto dall'utente su questo dispositivo (§6.2). */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(KEY) as Theme | null) ?? "light");
  useEffect(() => {
    localStorage.setItem(KEY, theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return [theme, setTheme];
}
