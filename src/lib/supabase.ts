import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("Faltan las variables de entorno de Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY)");
}

// Las claves nuevas de Supabase (sb_publishable_.../sb_secret_...) son strings opacos, no
// JWT. Sin sesión, el cliente manda esa clave como si fuera un Bearer JWT (fallback interno
// de supabase-js) — algunos servicios no lo toleran bien. La sacamos del header cuando
// detectamos ese formato para no repetir el bug de auth que ya nos costó todo este proyecto.
function isOpaqueApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

const supabaseFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  if (isOpaqueApiKey(SUPABASE_KEY) && headers.get("Authorization") === `Bearer ${SUPABASE_KEY}`) {
    headers.delete("Authorization");
  }
  headers.set("apikey", SUPABASE_KEY);
  return fetch(input, { ...init, headers });
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: supabaseFetch },
});
