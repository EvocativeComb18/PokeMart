import "server-only";

// Cliente de Supabase con la llave SECRETA (rol service_role).
//
// ⚠️ Solo lo importan src/lib/pedidos/pedidos.ts y src/lib/limite-ip.ts (que
// solo llama a la función rate_limit_check de la 0010). "server-only" hace que el
// build falle si algún archivo del navegador lo importa, y la variable no
// lleva el prefijo NEXT_PUBLIC_, así que Next.js nunca la manda al navegador.
//
// Por qué es seguro aunque la llave sea poderosa: en la base (0003_pedidos.sql)
// service_role NO puede escribir directo en pedidos, pedido_items ni
// productos. Solo puede leer y ejecutar las funciones (crear_pedido,
// confirmar_pago, ...), que validan todo y descuentan el stock de forma atómica.

import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

export function clienteServicio() {
  const { url } = supabaseEnv();
  const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!llave) {
    throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en .env.local");
  }
  return createClient(url, llave, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    // Sin caché: pedidos y pagos siempre se leen en el momento.
    global: {
      fetch: (entrada: RequestInfo | URL, opciones?: RequestInit) =>
        fetch(entrada, { ...opciones, cache: "no-store" }),
    },
  });
}
