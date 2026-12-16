/**
 * Valori pubblici del progetto Supabase (URL e chiave «publishable» sono fatti per
 * stare nel browser; i permessi li decide la RLS). Si sovrascrivono con le
 * variabili VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? "https://yezqqyyylfflmlgvdqov.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY: string =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_rqhKKr-1N-xI1KkrGdlw0g_dqhsywZb";
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? "0.1.0";
