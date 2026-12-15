// Pruebas locales (datos falsos, sin red ni base) del aviso de pedido
// pendiente y de la página de resultado:
// - comoPendiente decide por el mp_estado GUARDADO: pagable, rechazado o en
//   proceso; "Completar pago" solo cuando es pagable.
// - casoResultado: "en_proceso" con processing / in_process.
// - Cancelar con la orden ya cerrada en Mercado Pago (409 + failed) cuenta
//   como éxito y cancela aquí.
// Uso: node pruebas/correr.cjs pruebas/pagos/prueba-pedido-pendiente.ts

import { casoResultado } from "@/lib/mercadopago/caso-resultado";
import { cancelarPedidoCliente } from "@/lib/pedidos/cancelar";
import { comoPendiente } from "@/lib/pedidos/pedidos";
import { estadoParaBase } from "@/lib/mercadopago/procesar-orden";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

const AHORA = Date.parse("2026-12-15T10:00:00Z");
const fila = (mp_estado: string | null, minutos = 25, extra: Record<string, unknown> = {}) => ({
  id: "11111111-1111-4111-8111-111111111111",
  numero: 7,
  estado: "pendiente_pago" as const,
  vence_en: new Date(AHORA + minutos * 60_000).toISOString(),
  mp_orden_id: "ORD01X",
  mp_checkout_url: "https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1",
  mp_estado,
  ...extra,
});

async function main() {
  for (const e of [null, "created", "action_required"]) {
    const p = comoPendiente(fila(e), AHORA);
    ok(p?.situacion === "pagable" && "checkoutUrl" in p, `mp_estado ${e}: pagable (con Completar pago)`);
  }
  for (const e of ["failed", "canceled", "expired"]) {
    const p = comoPendiente(fila(e), AHORA);
    ok(p?.situacion === "rechazado" && !("checkoutUrl" in p), `mp_estado ${e}: rechazado, SIN Completar pago`);
  }
  for (const e of ["processing", "in_process"]) {
    const p = comoPendiente(fila(e), AHORA);
    ok(p?.situacion === "en_proceso" && !("checkoutUrl" in p), `mp_estado ${e}: en proceso, SIN Completar pago`);
  }
  ok(comoPendiente(fila("failed", 1), AHORA)?.situacion === "rechazado", "rechazado por vencer: se sigue ofreciendo cancelar");
  ok(comoPendiente(fila("processing", 1), AHORA)?.situacion === "en_proceso", "en proceso por vencer: se sigue explicando");
  ok(comoPendiente(fila(null, 2), AHORA) === null, "pagable con menos de 3 min: ya no se ofrece pagar");
  ok(comoPendiente(fila(null, 25, { mp_checkout_url: "https://evil.com/x" }), AHORA) === null, "enlace de pago inválido: no se ofrece pagar");
  ok(comoPendiente(fila("failed", 25, { estado: "pagado" }), AHORA) === null, "pedido pagado: sin aviso");

  const ped = (mpEstado: string | null) => ({ estado: "pendiente_pago" as const, requiereRevision: false, mpEstado });
  const proc = (status: string) => ({ estado: "no_aprobado" as const, pedidoId: "x", orden: { status, statusDetail: "x" } });
  ok(casoResultado(ped(null), proc("processing")) === "en_proceso", "resultado: orden processing → en_proceso");
  ok(casoResultado(ped("in_process"), null) === "en_proceso", "resultado sin consultar a MP, mp_estado guardado in_process → en_proceso");
  ok(casoResultado(ped(null), proc("failed")) === "sin_cargo", "resultado: orden failed → sin_cargo (No se hizo ningún cargo)");
  ok(casoResultado(ped(null), proc("action_required")) === "confirmando", "resultado: action_required → confirmando");
  ok(casoResultado(ped(null), { estado: "no_aprobado", pedidoId: "x", orden: { status: "action_required", statusDetail: "in_process" } }) === "en_proceso",
    "resultado: action_required + in_process → en_proceso");
  ok(casoResultado({ estado: "pagado", requiereRevision: false, mpEstado: "approved" }, proc("processed")) === "pagado", "resultado: pagado sigue igual");
  ok(casoResultado({ estado: "cancelado", requiereRevision: false, mpEstado: "approved", pagoConfirmado: true }, proc("processed")) === "cancelado_por_tienda",
    "resultado: pagado y luego cancelado por la tienda → cancelado_por_tienda (no \"lo estamos revisando\")");
  ok(casoResultado({ estado: "cancelado", requiereRevision: true, mpEstado: "approved", pagoConfirmado: false }, proc("processed")) === "revision",
    "resultado: pagado sin stock (cancelado sin cobro confirmado) sigue en revisión");

  ok(estadoParaBase({ status: "action_required", statusDetail: "in_process" }) === "in_process"
     && estadoParaBase({ status: "processing", statusDetail: "x" }) === "processing"
     && estadoParaBase({ status: "processed", statusDetail: "accredited" }) === "approved",
     "estado guardado: in_process / processing / approved según la orden");

  // Cancelar con la orden ya cerrada en Mercado Pago (409 + failed): éxito.
  let locales = 0;
  const r = await cancelarPedidoCliente("11111111-1111-4111-8111-111111111111", {
    obtenerPedido: async () => ({ estado: "pendiente_pago", mpOrdenId: "ORD01X", requiereRevision: false }),
    cancelarOrden: async () => "conflicto",
    procesarOrden: async () => ({ estado: "no_aprobado", pedidoId: "x", orden: { status: "failed", statusDetail: "rejected" } }) as never,
    cancelarPedidoPendiente: async () => { locales++; return true; },
  });
  ok(r === "cancelado" && locales === 1, "cancelar con orden fallida (409 de MP): cuenta como éxito y cancela aquí");

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
