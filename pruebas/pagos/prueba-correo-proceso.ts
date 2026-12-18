// Pruebas locales (datos falsos) del correo "tu pago está en proceso", de que
// un pago aprobado normal NO lo genera, y de la verificación con Mercado
// Pago antes de ofrecer o abrir "Completar pago".
// Uso: node pruebas/correr.cjs pruebas/pagos/prueba-correo-proceso.ts

import { NEGOCIO } from "@/config/negocio";
import { armarCorreoProceso, enviarCorreoProceso, type DependenciasCorreoProceso } from "@/lib/correo/pago-en-proceso";
import { procesarOrden, type DependenciasOrden } from "@/lib/mercadopago/procesar-orden";
import { obtenerPendienteVerificado } from "@/lib/pedidos/verificar-pendiente";
import type { PedidoPendiente } from "@/lib/pedidos/pedidos";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};
const PID = "22222222-2222-4222-8222-222222222222";

async function main() {
  // ── Contenido ─────────────────────────────────────────────────────────
  const c = armarCorreoProceso({ id: PID, numero: 1094 }, "https://tienda.example", true);
  ok(c.asunto === "[PRUEBA] PokeMart: el pago de tu pedido #1094 está en proceso", "asunto con número de pedido");
  ok(/NO se prepara hasta que el pago se acredite/.test(c.texto) && /No vuelvas a pagar/.test(c.texto), "dice que no se prepara hasta acreditarse y que no pague otra vez");
  ok(/volver a apartar tus piezas; si ya no hay, revisaremos tu caso y te devolveremos el pago/.test(c.texto), "explica qué pasa si se acredita después de vencer (reapartar o reembolsar)");
  ok(!/est[aá]n apartadas|quedan apartadas|apartadas para ti/i.test(c.texto + c.html), "NO promete que las piezas están apartadas");
  ok(c.texto.includes(`https://tienda.example/checkout/resultado?pedido=${PID}`) && c.html.includes(`checkout/resultado?pedido=${PID}`), "enlace al estado del pedido");
  // El único correo permitido es el de contacto de la TIENDA (pie del correo).
  ok(!/@|tel[eé]fono|calle|colonia|direcci[oó]n de env/i.test((c.texto + c.html).replaceAll(String(NEGOCIO.correoContacto), "")),
    "sin correo, teléfono ni dirección (solo el contacto de la tienda)");

  // ── Una sola vez ──────────────────────────────────────────────────────
  const log: string[] = [];
  let reclamado = false;
  const d: DependenciasCorreoProceso = {
    configurado: () => true,
    reclamar: async () => { if (reclamado) return false; reclamado = true; log.push("reclamar"); return true; },
    marcar: async () => { log.push("marcar"); return true; },
    liberar: async () => { log.push("liberar"); return true; },
    datos: async () => ({ email: "c@example.com", id: PID, numero: 1094 }),
    enviar: async (x) => { log.push(`enviar:${x.llaveIdempotencia}`); return "enviado"; },
    destinatario: (e) => ({ para: e, redirigido: false }),
    sitio: () => "https://tienda.example",
  };
  const ci = console.info; console.info = () => {};
  const a = await enviarCorreoProceso(PID, d);
  const b = await enviarCorreoProceso(PID, d);
  console.info = ci;
  ok(a === "enviado" && b === "omitido" && log.filter((l) => l.startsWith("enviar")).length === 1 && log.includes(`enviar:pedido-proceso-${PID}`),
    "se manda una sola vez (reclamo) con llave pedido-proceso-<id>");

  // ── procesarOrden: cuándo se programa ─────────────────────────────────
  const casos = [
    { status: "processing", detail: "in_process", res: "no_aprobado", proceso: 1, pago: 0, n: "orden processing → correo en proceso" },
    { status: "action_required", detail: "in_process", res: "no_aprobado", proceso: 1, pago: 0, n: "status_detail in_process → correo en proceso" },
    { status: "processed", detail: "accredited", res: "pagado", proceso: 0, pago: 1, n: "pago aprobado normal → SOLO correo de pago, NO el de en proceso" },
    { status: "failed", detail: "rejected", res: "no_aprobado", proceso: 0, pago: 0, n: "pago rechazado → ningún correo" },
    { status: "created", detail: "created", res: "no_aprobado", proceso: 0, pago: 0, n: "orden recién creada → ningún correo" },
  ] as const;
  for (const k of casos) {
    let proceso = 0, pago = 0;
    const dep: DependenciasOrden = {
      obtenerOrden: async () => ({ id: "ORD1", status: k.status, statusDetail: k.detail, totalPagadoCentavos: null, moneda: "MXN", externalReference: PID }),
      confirmarPago: async () => k.res,
      liberarPedidosVencidos: async () => {},
      totalPedido: async () => 1000,
      programarCorreoPago: async () => { pago++; },
      programarCorreoProceso: async () => { proceso++; },
    };
    const ci2 = console.info; console.info = () => {};
    await procesarOrden("ORD1", {}, dep);
    console.info = ci2;
    ok(proceso === k.proceso && pago === k.pago, k.n);
  }

  // ── Verificación con Mercado Pago (caso #1094: mp_estado vacío) ───────
  const pagable: PedidoPendiente = { situacion: "pagable", id: PID, numero: 1094, venceEn: "", mpEstado: null, minutos: 20, ordenId: "ORD1", checkoutUrl: "https://www.mercadopago.com.mx/x" };
  const enProceso: PedidoPendiente = { situacion: "en_proceso", id: PID, numero: 1094, venceEn: "", mpEstado: "processing" };
  {
    let lecturas = 0, consultas = 0;
    const r = await obtenerPendienteVerificado(PID, { forzar: true }, {
      obtener: async () => (lecturas++ === 0 ? pagable : enProceso),
      procesar: async () => { consultas++; },
    });
    ok(r.verificado && r.pendiente?.situacion === "en_proceso" && consultas === 1,
      "mp_estado vacío pero MP dice processing: tras consultar ya NO es pagable (no se ofrece Completar pago)");
  }
  {
    const ce = console.error; console.error = () => {};
    const r = await obtenerPendienteVerificado(PID, { forzar: true }, {
      obtener: async () => pagable,
      procesar: async () => { throw new Error("red"); },
    });
    console.error = ce;
    ok(!r.verificado, "Mercado Pago no responde al pulsar Completar pago: no se considera verificado (no se manda a pagar)");
  }
  {
    let consultas = 0;
    const r = await obtenerPendienteVerificado(PID, { forzar: true }, {
      obtener: async () => enProceso,
      procesar: async () => { consultas++; },
    });
    ok(r.pendiente?.situacion === "en_proceso" && consultas === 0, "ya guardado en proceso: no consulta otra vez");
  }

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
