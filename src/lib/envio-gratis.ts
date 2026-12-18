import "server-only";

// Lee el monto de envío gratis de la base (0014): public.ajustes_tienda, por
// la función envio_gratis_desde_centavos() con la llave pública. Es la MISMA
// fuente que usa crear_pedido, así el carrito y el checkout muestran lo
// mismo que se cobrará.
//
// - null = sin envío gratis.
// - Si la 0014 no está aplicada (la función no existe) o la base falla: null
//   (se muestra la tarifa normal; el pedido igual decide en la base). Se
//   registra como aviso una sola vez por servidor, sin datos.
// - Sin caché: se lee en cada cotización.

import { createClient } from "@supabase/supabase-js";
import { registrarAviso } from "@/lib/registro";
import { supabaseEnv } from "@/lib/supabase/env";

let avisado = false;

export type LectorEnvioGratis = () => Promise<number | null>;

export const leerEnvioGratisDesde: LectorEnvioGratis = async () => {
  try {
    const { url, anonKey } = supabaseEnv();
    const cliente = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (e: RequestInfo | URL, o?: RequestInit) => fetch(e, { ...o, cache: "no-store" }) },
    });
    const { data, error } = await cliente.rpc("envio_gratis_desde_centavos");
    if (error) throw Object.assign(new Error("rpc"), { code: error.code });
    return interpretarMonto(data);
  } catch (error) {
    if (!avisado) {
      avisado = true;
      const codigo = (error as { code?: unknown })?.code;
      registrarAviso("envio/gratis_no_disponible", {
        codigo: typeof codigo === "string" && /^[A-Za-z0-9_]{1,20}$/.test(codigo) ? codigo : "error",
      });
    }
    return null;
  }
};

/** Solo un entero positivo es un monto válido; cualquier otra cosa = sin envío gratis. */
export function interpretarMonto(valor: unknown): number | null {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor > 0 ? valor : null;
}
