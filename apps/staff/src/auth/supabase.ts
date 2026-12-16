import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../config.js";

let client: Promise<SupabaseClient> | null = null;

/** Client Supabase caricato solo quando serve (login online): offline l'app non lo scarica nemmeno. */
export function supabase(): Promise<SupabaseClient> {
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, storageKey: "plateform.supabase", autoRefreshToken: true },
    }),
  );
  return client;
}
