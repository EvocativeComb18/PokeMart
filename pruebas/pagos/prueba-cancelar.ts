// Prueba local (datos falsos, sin red ni base). Uso: node pruebas/correr.cjs pruebas/pagos/prueba-cancelar.ts
// Pruebas locales: cancelarPedidoCliente, vencimientoOrden, esUrlCheckoutMp.
import { cancelarPedidoCliente, type DependenciasCancelar } from "@/lib/pedidos/cancelar";
import { vencimientoOrden, esUrlCheckoutMp } from "@/lib/mercadopago/api";
import { readFileSync } from "node:fs";

let fallas = 0;
const ok = (c: boolean, n: string) => { console.log((c ? "OK    " : "FALLA ") + n); if (!c) fallas++; };

const PID = "11111111-1111-4111-8111-111111111111";
function deps(o: Partial<DependenciasCancelar> & { estado?: string }) {
  const llamadas = { cancelarLocal: 0, procesar: 0 };
  const d: DependenciasCancelar = {
    obtenerPedido: async () => ({ estado: (o.estado ?? "pendiente_pago") as never, mpOrdenId: "ORD01X", requiereRevision: false }),
    cancelarOrden: async () => "cancelada",
    procesarOrden: async () => { llamadas.procesar++; return { estado: "no_aprobado", pedidoId: PID, orden: { status: "processing", statusDetail: "in_process" } } as never; },
    cancelarPedidoPendiente: async () => { llamadas.cancelarLocal++; return true; },
    ...o,
  };
  const orig = d.cancelarPedidoPendiente;
  d.cancelarPedidoPendiente = async (id) => { llamadas.cancelarLocal++; return orig === d.cancelarPedidoPendiente ? true : o.cancelarPedidoPendiente ? o.cancelarPedidoPendiente(id) : true; };
  return { d, llamadas };
}

async function main() {
  let r, x;
  x = deps({}); r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "cancelado" && x.llamadas.cancelarLocal === 1, "200: cancela aquí");
  x = deps({ cancelarOrden: async () => "no_existe" }); r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "cancelado" && x.llamadas.cancelarLocal === 1, "404: cancela aquí");
  x = deps({ cancelarOrden: async () => "error" }); r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "reintentar" && x.llamadas.cancelarLocal === 0, "red/429/5xx: NO cancela aquí, reintentar");
  x = deps({ cancelarOrden: async () => "conflicto" }); r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "en_proceso" && x.llamadas.cancelarLocal === 0 && x.llamadas.procesar === 1, "409 + en proceso: procesa con confirmar_pago y NO cancela");
  x = deps({ cancelarOrden: async () => "conflicto", procesarOrden: async () => ({ estado: "pagado", pedidoId: PID, orden: { status: "processed", statusDetail: "accredited" } }) });
  r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "ya_pagado" && x.llamadas.cancelarLocal === 0, "409 + pagada: ya_pagado, no cancela");
  x = deps({ cancelarOrden: async () => "conflicto", procesarOrden: async () => ({ estado: "monto_distinto", pedidoId: PID, orden: { status: "processed", statusDetail: "accredited" } }) });
  r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "revision" && x.llamadas.cancelarLocal === 0, "409 + monto distinto: revisión, no cancela");
  for (const st of ["failed", "canceled", "expired"]) {
    x = deps({ cancelarOrden: async () => "conflicto", procesarOrden: async () => ({ estado: "no_aprobado", pedidoId: PID, orden: { status: st, statusDetail: st } }) });
    r = await cancelarPedidoCliente(PID, x.d);
    ok(r === "cancelado" && x.llamadas.cancelarLocal === 1, `409 + ${st}: cancela aquí`);
  }
  x = deps({ cancelarOrden: async () => "conflicto", procesarOrden: async () => { throw new Error("red"); } });
  r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "reintentar" && x.llamadas.cancelarLocal === 0, "409 + consulta falla: reintentar, no cancela");
  x = deps({ cancelarPedidoPendiente: async () => null }); r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "reintentar", "base falla al cancelar: reintentar");
  x = deps({ estado: "pagado" }); r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "ya_pagado" && x.llamadas.cancelarLocal === 0, "pedido ya pagado: no llama a Mercado Pago");
  x = deps({ obtenerPedido: async () => null }); r = await cancelarPedidoCliente(PID, x.d);
  ok(r === "no_existe", "pedido inexistente");

  // Vencimiento desde vence_en
  const ahora = Date.parse("2026-12-13T10:00:00Z");
  ok(vencimientoOrden("2026-12-13T10:30:00Z", ahora) === "PT29M", "30 min restantes -> PT29M (margen 1 min)");
  ok(vencimientoOrden("2026-12-13T10:29:59.500Z", ahora) === "PT28M", "29:59.5 restantes -> PT28M (redondea hacia abajo)");
  ok(vencimientoOrden("2026-12-13T10:05:59Z", ahora) === null, "menos de 5 min útiles -> no crea orden");
  ok(vencimientoOrden("basura", ahora) === null, "fecha inválida -> null");
  for (let s = 0; s < 3600; s += 7) {
    const v = new Date(ahora + s * 1000).toISOString();
    const e = vencimientoOrden(v, ahora);
    if (e && ahora + Number(e.slice(2, -1)) * 60000 > Date.parse(v) - 60000) { ok(false, "orden vence después del pedido " + s); break; }
  }
  ok(true, "barrido 0-60 min: la orden nunca vence después de vence_en - 1 min");

  // Misma regla que la SQL (lee el regex del archivo de la migración)
  const sql = readFileSync("supabase/migrations/0005_checkout_url_y_correo.sql", "utf8");
  const reSql = new RegExp(sql.match(/p_url ~ '([^']+)'/)![1]);
  const prueba = readFileSync("supabase/pruebas/0005_prueba.sql", "utf8");
  const lista = (n: string) => [...prueba.split(n)[1].split("];")[0].matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"));
  const buenas = lista("v_buenas text[] := array["), malas = lista("v_malas text[] := array[");
  ok(buenas.length === 5 && buenas.every((u) => esUrlCheckoutMp(u) && reSql.test(u)), `5 enlaces buenos aceptados por JS y SQL`);
  ok(malas.length === 16 && malas.every((u) => !esUrlCheckoutMp(u) && !reSql.test(u)), `16 enlaces malos rechazados por JS y SQL`);
  ok(!esUrlCheckoutMp(null) && !esUrlCheckoutMp("https://www.mercadopago.com.mx/" + "a".repeat(2050)), "null y más de 2048 caracteres rechazados");
  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
