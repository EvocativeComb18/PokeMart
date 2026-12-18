// Prueba local (datos falsos, sin red ni base). Uso: node pruebas/correr.cjs pruebas/pagos/prueba-correo-pago.ts
import { enviarCorreoPago, armarCorreoPago, type DependenciasCorreo } from "@/lib/correo/confirmacion-pago";
import { destinatarioReal, enviarCorreo } from "@/lib/correo/resend";
import { NEGOCIO, pendiente } from "@/config/negocio";
import { cancelarOrden } from "@/lib/mercadopago/api";
import { procesarOrden, type DependenciasOrden } from "@/lib/mercadopago/procesar-orden";

let fallas = 0;
const ok = (c: boolean, n: string) => { console.log((c ? "OK    " : "FALLA ") + n); if (!c) fallas++; };
const PID = "22222222-2222-4222-8222-222222222222";
const pedido = { id: PID, numero: 7, estado: "pagado", subtotalCentavos: 1000, envioCentavos: 15000, totalCentavos: 16000,
  venceEn: "", mpOrdenId: "ORD1", mpEstado: "approved", requiereRevision: false,
  items: [{ slug: "x", nombre: "Caja <b>Élite</b> & \"Mega\"", tipo: "producto_sellado", cantidad: 1, precioUnitarioCentavos: 1000, subtotalCentavos: 1000 }] } as never;

function deps(o: Partial<DependenciasCorreo> = {}) {
  const log: string[] = [];
  const d: DependenciasCorreo = {
    configurado: () => true,
    reclamar: async () => { log.push("reclamar"); return true; },
    marcar: async () => { log.push("marcar"); return true; },
    liberar: async () => { log.push("liberar"); return true; },
    datos: async () => ({ email: "comprador@example.com", pedido }),
    enviar: async (x) => { log.push("enviar:" + x.para + ":" + x.llaveIdempotencia); return "enviado"; },
    destinatario: (e) => ({ para: e, redirigido: false }),
    sitio: () => "https://tienda.example",
    ...o,
  };
  return { d, log };
}

async function main() {
  let x = deps({ configurado: () => false });
  ok(await enviarCorreoPago(PID, x.d) === "omitido" && x.log.length === 0, "sin configurar: no hace nada");
  x = deps({ reclamar: async () => false });
  ok(await enviarCorreoPago(PID, x.d) === "omitido" && !x.log.some((l) => l.startsWith("enviar")), "no se pudo reclamar (ya enviado/otro servidor): no envía");
  x = deps();
  ok(await enviarCorreoPago(PID, x.d) === "enviado" && x.log.join(",") === `reclamar,enviar:comprador@example.com:pedido-pago-${PID},marcar`, "envío correcto: reclamar → enviar (llave pedido-pago-<id>) → marcar");
  x = deps({ enviar: async () => "error" });
  ok(await enviarCorreoPago(PID, x.d) === "error" && x.log.at(-1) === "liberar" && !x.log.includes("marcar"), "envío fallido: libera, no marca");
  x = deps({ datos: async () => { throw new Error("base"); } });
  ok(await enviarCorreoPago(PID, x.d) === "error" && x.log.at(-1) === "liberar", "base falla al leer: libera y no lanza");
  x = deps({ reclamar: async () => { throw new Error("x"); } });
  ok(await enviarCorreoPago(PID, x.d) === "error", "error inesperado: no lanza");

  const c = armarCorreoPago(pedido, "https://tienda.example", false);
  ok(c.html.includes("Caja &lt;b&gt;Élite&lt;/b&gt; &amp; &quot;Mega&quot;") && !c.html.includes("<b>Élite"), "HTML escapado");
  ok(c.texto.includes(`https://tienda.example/checkout/resultado?pedido=${PID}`) && c.texto.includes("#7") && c.texto.includes("$160.00"), "incluye enlace, número y total");
  ok(!/comprador@|tel[eé]fono|calle|colonia/i.test(c.html + c.texto + c.asunto), "sin correo, teléfono ni dirección en el contenido");
  ok(armarCorreoPago(pedido, "https://t", true).asunto.startsWith("[PRUEBA] "), "redirigido: asunto marcado [PRUEBA]");

  const env = process.env as Record<string, string | undefined>;
  env.CORREO_REDIRIGIR_A = "yo@example.com"; env.NODE_ENV = "development";
  ok(destinatarioReal("c@example.com")?.para === "yo@example.com", "desarrollo: redirige a CORREO_REDIRIGIR_A");
  env.NODE_ENV = "production";
  ok(destinatarioReal("c@example.com")?.para === "c@example.com", "producción: ignora CORREO_REDIRIGIR_A");
  ok(destinatarioReal("a@b.c\nBcc: x@y.z") === null, "dirección con salto de línea rechazada");
  env.VERCEL = "1"; env.VERCEL_ENV = "preview";
  ok(destinatarioReal("c@example.com")?.para === "yo@example.com", "vista previa de Vercel (NODE_ENV=production): SÍ redirige");
  env.VERCEL_ENV = "production";
  ok(destinatarioReal("c@example.com")?.para === "c@example.com", "Vercel producción: ignora CORREO_REDIRIGIR_A");
  delete env.VERCEL; delete env.VERCEL_ENV;
  env.NODE_ENV = "development"; delete env.CORREO_REDIRIGIR_A;

  // enviarCorreo con fetch falso: headers y que no registre la dirección.
  env.RESEND_API_KEY = "re_FALSA"; env.CORREO_REMITENTE = "PokeMart <onboarding@resend.dev>";
  const logs: string[] = []; const ce = console.error; console.error = (...a) => logs.push(a.join(" "));
  let visto: RequestInit | undefined; let url = "";
  globalThis.fetch = (async (u: string, i: RequestInit) => { url = u; visto = i; return new Response("{\"id\":\"1\"}", { status: 200 }); }) as never;
  const r1 = await enviarCorreo({ para: "c@example.com", asunto: "a", html: "h", texto: "t", llaveIdempotencia: "pedido-pago-1", pedidoId: PID });
  const h = visto?.headers as Record<string, string>;
  ok(r1 === "enviado" && url === "https://api.resend.com/emails" && h["Idempotency-Key"] === "pedido-pago-1" && h.Authorization === "Bearer re_FALSA", "Resend: URL, llave de idempotencia y autorización");
  const cuerpo1 = JSON.parse(String(visto?.body)) as { reply_to?: string[]; to?: string[] };
  ok(JSON.stringify(cuerpo1.reply_to) === JSON.stringify([String(NEGOCIO.correoContacto)]) && cuerpo1.to?.[0] === "c@example.com",
    "reply_to = correo de contacto de negocio.ts (las respuestas llegan a un buzón real)");
  const contactoAntes = NEGOCIO.correoContacto;
  NEGOCIO.correoContacto = pendiente("correo de contacto");
  await enviarCorreo({ para: "c@example.com", asunto: "a", html: "h", texto: "t", llaveIdempotencia: "k0", pedidoId: PID });
  const cuerpo2 = JSON.parse(String(visto?.body)) as Record<string, unknown>;
  NEGOCIO.correoContacto = "correo raro\nBcc: x@y.z";
  await enviarCorreo({ para: "c@example.com", asunto: "a", html: "h", texto: "t", llaveIdempotencia: "k1", pedidoId: PID });
  const cuerpo3 = JSON.parse(String(visto?.body)) as Record<string, unknown>;
  NEGOCIO.correoContacto = contactoAntes;
  ok(!("reply_to" in cuerpo2) && !("reply_to" in cuerpo3), "correo de contacto pendiente o inválido: sin reply_to");
  globalThis.fetch = (async () => new Response("{\"message\":\"c@example.com inválido\"}", { status: 422 })) as never;
  const r2 = await enviarCorreo({ para: "c@example.com", asunto: "a", html: "h", texto: "t", llaveIdempotencia: "k", pedidoId: PID });
  ok(r2 === "error" && logs.length === 1 && logs[0].includes("http=422") && !logs.join().includes("c@example.com") && !logs.join().includes("re_FALSA"), "error 422: solo registra código e id (sin dirección ni llave)");

  // cancelarOrden: mapeo de respuestas
  env.MERCADOPAGO_ACCESS_TOKEN = "TOKEN_FALSO";
  const casos: [number | "red", string][] = [[200, "cancelada"], [404, "no_existe"], [409, "conflicto"], [429, "error"], [500, "error"], [503, "error"], ["red", "error"]];
  for (const [st, esperado] of casos) {
    let hdr: Record<string, string> = {};
    globalThis.fetch = (async (_u: string, i: RequestInit) => { hdr = i.headers as never; if (st === "red") throw new TypeError("fetch failed"); return new Response("{}", { status: st }); }) as never;
    const r = await cancelarOrden("ORD01ABC", PID);
    ok(r === esperado && (st === "red" || hdr["X-Idempotency-Key"].startsWith(`cancelar-${PID}-`)), `cancelarOrden ${st} -> ${esperado}`);
  }
  const llaves: string[] = [];
  globalThis.fetch = (async (_u: string, i: RequestInit) => { llaves.push((i.headers as Record<string, string>)["X-Idempotency-Key"]); return new Response("{}", { status: 409 }); }) as never;
  await cancelarOrden("ORD01ABC", PID); await cancelarOrden("ORD01ABC", PID);
  ok(llaves.length === 2 && llaves[0] !== llaves[1], "cada intento de cancelar usa una llave distinta");
  ok(!logs.join().includes("TOKEN_FALSO"), "el token de Mercado Pago nunca se registra");
  console.error = ce;

  // procesarOrden: correo solo cuando quedó pagado
  for (const [res, debe] of [["pagado", true], ["pagado_tras_vencer", true], ["ya_pagado", true], ["no_aprobado", false], ["monto_distinto", false], ["pagado_sin_stock", false]] as const) {
    let correo = 0;
    const d: DependenciasOrden = {
      obtenerOrden: async () => ({ id: "ORD1", status: "processed", statusDetail: "accredited", totalPagadoCentavos: 16000, moneda: "MXN", externalReference: PID }),
      confirmarPago: async () => res, liberarPedidosVencidos: async () => {}, totalPedido: async () => 16000,
      programarCorreoPago: async () => { correo++; }, programarCorreoProceso: async () => {},
    };
    const ci = console.info; console.info = () => {};
    await procesarOrden("ORD1", {}, d); console.info = ci;
    ok((correo === 1) === debe, `procesarOrden ${res}: ${debe ? "manda" : "no manda"} correo`);
  }
  // Tiempo límite de 5 s con Resend: un fetch que nunca responde cuenta como fallido.
  globalThis.fetch = ((_u: string, i: RequestInit) => new Promise((_r, rej) => i.signal?.addEventListener("abort", () => rej(i.signal?.reason)))) as never;
  const ce2 = console.error; const l2: string[] = []; console.error = (...a) => l2.push(a.join(" "));
  const vivo = setInterval(() => {}, 1000); const t0 = Date.now();
  const rt = await enviarCorreo({ para: "c@example.com", asunto: "a", html: "h", texto: "t", llaveIdempotencia: "k", pedidoId: PID });
  const dt = Date.now() - t0; clearInterval(vivo); console.error = ce2;
  ok(rt === "error" && dt >= 4900 && dt < 6500 && l2.join().includes("correo/red"), `Resend sin respuesta: se corta a los 5 s (${dt} ms) y cuenta como fallido`);
  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
