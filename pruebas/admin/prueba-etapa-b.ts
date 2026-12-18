// Pruebas locales de la etapa B del panel con datos FALSOS (sin red ni base):
// fotos (firma de bytes, tamaño, nombre uuid, admin), acciones sobre pedidos
// (admin primero, validación, correo solo al enviar), correo de envío
// (escapado, sin datos personales, reclamo) y reglas de URLs de fotos.
// Uso: node pruebas/correr.cjs pruebas/admin/prueba-etapa-b.ts

import { NEGOCIO } from "@/config/negocio";
import { cancelarPagadoCon, corregirGuiaCon, marcarEnviadoCon, reenviarCorreoEnvioCon, resolverRevisionCon, type DependenciasPedido } from "@/lib/admin/acciones-pedido";
import { detectarTipoImagen, quitarFotoCon, subirFotoCon, type DependenciasFotos } from "@/lib/admin/fotos-producto";
import { armarCorreoEnvio, enviarCorreoEnvio, type DependenciasCorreoEnvio } from "@/lib/correo/aviso-envio";
import { esFotoValida, nombreFotoStorage } from "@/lib/fotos";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://proyecto.supabase.co";
const ORIGEN = "https://proyecto.supabase.co/storage/v1/object/public/productos/";
const ADMIN = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "a@example.com" };
const PID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const FECHA = "2026-12-14T09:00:00.123456+00:00";

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const WEBP = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);
const AVIF = new Uint8Array([0, 0, 0, 0x1c, ...Buffer.from("ftypavif"), 0, 0, 0, 0, ...Buffer.from("avifmif1miaf")]);
const AVIF_COMPAT = new Uint8Array([0, 0, 0, 0x1c, ...Buffer.from("ftypmif1"), 0, 0, 0, 0, ...Buffer.from("mif1avifmiaf")]);
const SVG = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
const HTML = new Uint8Array(Buffer.from("<html><script>alert(1)</script></html>"));
const HEIC = new Uint8Array([0, 0, 0, 0x18, ...Buffer.from("ftypheic"), 0, 0, 0, 0, ...Buffer.from("mif1heic")]);
// JPEG en CMYK (Adobe): empieza igual (FF D8 FF) con un segmento APP14 "Adobe".
const JPG_CMYK = new Uint8Array([0xff, 0xd8, 0xff, 0xee, 0, 0x0e, ...Buffer.from("Adobe"), 0, 0x64, 0, 0, 0, 0, 2]);

function archivo(bytes: Uint8Array<ArrayBuffer> | Uint8Array, tipo: string, nombre = "../../etc/passwd.jpg"): File {
  return new File([new Uint8Array(bytes)], nombre, { type: tipo });
}
function fd(campos: Record<string, string | File>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

function depsFotos(o: { admin?: typeof ADMIN | null; fotos?: string[]; updated?: string; actualizar?: "ok" | "cambio" | "no_autorizado" | "lanza_pero_guardo" } = {}) {
  let guardadas: string[] | null = null;
  const log: string[] = [];
  const d: DependenciasFotos = {
    verificarAdmin: async () => (o.admin === undefined ? ADMIN : o.admin),
    obtenerProducto: async () => { log.push("leer"); return { fotos: guardadas ?? o.fotos ?? [], updated_at: o.updated ?? FECHA }; },
    subirArchivo: async (n, _b, ct) => { log.push(`subir:${n}:${ct}`); return true; },
    borrarArchivo: async (n) => { log.push(`borrar:${n}`); },
    actualizarFotos: async (_id, fotos) => {
      log.push(`actualizar:${fotos.length}`);
      if (o.actualizar === "lanza_pero_guardo") { guardadas = fotos; throw new Error("red"); }
      if (o.actualizar === "no_autorizado") return { ok: false, motivo: "no_autorizado" };
      return o.actualizar === "cambio" ? { ok: false, motivo: "cambio_concurrente" } : { ok: true, id: PID };
    },
    nuevoNombre: () => UUID,
  };
  return { d, log };
}

function depsPedido(admin: typeof ADMIN | null, respuesta = "enviado") {
  const log: string[] = [];
  const d: DependenciasPedido = {
    verificarAdmin: async () => admin,
    llamar: async (f, args) => { log.push(`${f}:${JSON.stringify(args)}`); return respuesta; },
    programarCorreoEnvio: (id) => { log.push(`correo:${id}`); },
  };
  return { d, log };
}

async function main() {
  // ── Firma de bytes ────────────────────────────────────────────────────
  ok(detectarTipoImagen(JPG) === "jpg" && detectarTipoImagen(PNG) === "png" && detectarTipoImagen(WEBP) === "webp", "firmas JPG, PNG y WebP reconocidas");
  ok(detectarTipoImagen(AVIF) === "avif" && detectarTipoImagen(AVIF_COMPAT) === "avif", "AVIF reconocido (marca principal o compatible)");
  ok(detectarTipoImagen(SVG) === null && detectarTipoImagen(HTML) === null && detectarTipoImagen(new Uint8Array()) === null, "SVG, HTML y vacío rechazados");

  // ── Subir foto ────────────────────────────────────────────────────────
  let x = depsFotos({ admin: null });
  let r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(JPG, "image/jpeg") }));
  ok(!r.ok && r.error === "No autorizado." && x.log.length === 0, "sin admin: No autorizado y no lee ni sube nada");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(SVG, "image/svg+xml", "x.svg") }));
  ok(!r.ok && !x.log.some((l) => l.startsWith("subir")), "SVG declarado: rechazado");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(SVG, "image/png", "x.png") }));
  ok(!r.ok && /JPG, PNG, WebP o AVIF/.test(r.error) && !x.log.some((l) => l.startsWith("subir")), "SVG disfrazado de PNG: rechazado por los bytes y el mensaje dice los formatos aceptados");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(HTML, "image/jpeg", "x.jpg") }));
  ok(!r.ok && !x.log.some((l) => l.startsWith("subir")), "HTML con extensión .jpg: rechazado");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(WEBP, "image/jpeg", "foto.jpg") }));
  ok(r.ok && x.log.includes(`subir:${UUID}.webp:image/webp`), "WebP real con extensión .jpg: aceptado como uuid.webp con content-type image/webp");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(WEBP, "image/png", "foto.png") }));
  ok(r.ok && x.log.includes(`subir:${UUID}.webp:image/webp`), "WebP real con extensión .png: aceptado como uuid.webp con content-type image/webp");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(PNG, "image/jpeg", "foto.jpg") }));
  ok(r.ok && x.log.includes(`subir:${UUID}.png:image/png`), "PNG con extensión .jpg: aceptado como uuid.png");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(WEBP, "", "sin-tipo") }));
  ok(r.ok && x.log.includes(`subir:${UUID}.webp:image/webp`), "WebP sin tipo declarado por el navegador: aceptado");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(JPG_CMYK, "image/jpeg") }));
  ok(r.ok && x.log.includes(`subir:${UUID}.jpg:image/jpeg`), "JPG en CMYK: aceptado como JPG");
  {
    const infos: string[] = []; const ci = console.info; console.info = (...a) => infos.push(a.join(" "));
    x = depsFotos();
    r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(HEIC, "image/heic", "IMG_1234 de Fernando.heic") }));
    console.info = ci;
    ok(!r.ok && /HEIC/.test(r.error) && !x.log.some((l) => l.startsWith("subir")), "HEIC (iPhone): rechazado con mensaje que explica cómo exportar a JPG");
    ok(infos.length === 1 && infos[0].includes("formato=heic") && infos[0].includes("primeros_bytes=0000001866747970") && infos[0].includes(`bytes_total=${HEIC.length}`)
       && !infos[0].includes("IMG_1234") && !infos[0].includes("Fernando"),
       "registro del rechazo: formato, primeros bytes y tamaño, SIN nombre de archivo");
  }
  {
    const infos: string[] = []; const ci = console.info; console.info = (...a) => infos.push(a.join(" "));
    x = depsFotos();
    r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(new Uint8Array(Buffer.from("Juan Pérez,5512345678,Calle 1")), "image/jpeg", "clientes.jpg") }));
    console.info = ci;
    ok(!r.ok && infos.length === 1 && infos[0].includes("primeros_bytes=texto_omitido") && !infos[0].includes("4a75616e"),
      "archivo de texto (por ejemplo un CSV) rechazado: el registro NO guarda sus primeros bytes");
  }
  x = depsFotos();
  const grande = new Uint8Array(4 * 1024 * 1024 + 1); grande.set(JPG);
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(grande, "image/jpeg") }));
  ok(!r.ok && /4 MB/.test(r.error) && !x.log.some((l) => l.startsWith("subir")), "más de 4 MB (límite de Vercel): rechazado");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(JPG, "image/jpeg", "<script>.jpg") }));
  ok(r.ok && x.log.includes(`subir:${UUID}.jpg:image/jpeg`) && x.log.includes("actualizar:1"), "JPG válido: se sube como <uuid>.jpg (nunca el nombre del usuario)");
  x = depsFotos({ fotos: Array.from({ length: 8 }, (_, i) => `/productos/f${i}.jpg`) });
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(JPG, "image/jpeg") }));
  ok(!r.ok && /Máximo 8/.test(r.error), "ya tiene 8 fotos: rechazado");
  x = depsFotos({ updated: "2026-12-14T10:00:00+00:00" });
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(JPG, "image/jpeg") }));
  ok(!r.ok && !x.log.some((l) => l.startsWith("subir")), "producto cambiado desde que se abrió la página: no sube");
  x = depsFotos({ actualizar: "cambio" });
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(WEBP, "image/webp") }));
  ok(!r.ok && x.log.includes(`borrar:${UUID}.webp`), "si no se pudo guardar en el producto, se borra el archivo subido");
  x = depsFotos({ actualizar: "no_autorizado" });
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(JPG, "image/jpeg") }));
  ok(!r.ok && r.error === "No autorizado." && x.log.includes(`borrar:${UUID}.jpg`), "la base no deja guardar (RLS): No autorizado y se borra el archivo");
  x = depsFotos({ actualizar: "lanza_pero_guardo" });
  r = await subirFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: archivo(JPG, "image/jpeg") }));
  ok(!r.ok && !x.log.some((l) => l.startsWith("borrar")), "se perdió la respuesta pero la base SÍ guardó: el archivo NO se borra");
  x = depsFotos();
  r = await subirFotoCon(x.d, fd({ id: "no-uuid", actualizado_en: FECHA, foto: archivo(JPG, "image/jpeg") }));
  ok(!r.ok && x.log.length === 0, "id inválido: no hace nada");

  // ── Quitar foto ───────────────────────────────────────────────────────
  const fotoS = `${ORIGEN}${UUID}.jpg`;
  x = depsFotos({ admin: null, fotos: [fotoS] });
  r = await quitarFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: fotoS }));
  ok(!r.ok && x.log.length === 0, "quitar sin admin: No autorizado y no toca nada");
  x = depsFotos({ fotos: [fotoS, "/productos/a.jpg"] });
  r = await quitarFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: fotoS }));
  ok(r.ok && x.log.includes("actualizar:1") && x.log.includes(`borrar:${UUID}.jpg`), "quitar foto de Storage: la saca del producto y borra el archivo");
  x = depsFotos({ fotos: ["/productos/a.jpg"] });
  r = await quitarFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: "/productos/a.jpg" }));
  ok(r.ok && !x.log.some((l) => l.startsWith("borrar")), "quitar foto local: no intenta borrar nada del bucket");
  x = depsFotos({ fotos: [fotoS] });
  r = await quitarFotoCon(x.d, fd({ id: PID, actualizado_en: FECHA, foto: `${ORIGEN}dddddddd-dddd-4ddd-8ddd-dddddddddddd.jpg` }));
  ok(!r.ok && !x.log.some((l) => l.startsWith("borrar") || l.startsWith("actualizar")), "quitar una foto que no es del producto: no borra nada (no se borran archivos ajenos)");

  // ── Reglas de URLs ────────────────────────────────────────────────────
  ok(esFotoValida(`${ORIGEN}${UUID}.png`) && esFotoValida("/productos/x.jpg"), "foto de Storage con uuid y foto local: válidas");
  for (const u of [`${ORIGEN}foto.jpg`, `${ORIGEN}${UUID}.svg`, `https://evil.supabase.co/storage/v1/object/public/productos/${UUID}.jpg`,
                   `${ORIGEN}../${UUID}.jpg`, `${ORIGEN}${UUID}.jpg?x=1`, "https://evil.com/x.jpg"]) {
    ok(!esFotoValida(u) && nombreFotoStorage(u) === null, `URL rechazada: ${u.replace("https://proyecto.supabase.co", "<supabase>")}`);
  }

  // ── Acciones sobre pedidos ────────────────────────────────────────────
  const valido = { pedido: PID, paqueteria: "Estafeta", guia: "ABC-123 456", confirmo: "si" };
  for (const [nombre, fn] of [["marcar enviado", marcarEnviadoCon], ["corregir guía", corregirGuiaCon]] as const) {
    const y = depsPedido(null);
    const res = await fn(y.d, fd(valido));
    ok(!res.ok && res.error === "No autorizado." && y.log.length === 0, `${nombre} sin admin: No autorizado y no llama a la base`);
  }
  {
    const y = depsPedido(null);
    const res = await resolverRevisionCon(y.d, fd({ pedido: PID, nota: "Reembolsado" }));
    ok(!res.ok && res.error === "No autorizado." && y.log.length === 0, "resolver revisión sin admin: No autorizado y no llama a la base");
  }
  {
    const y = depsPedido(ADMIN);
    const res = await marcarEnviadoCon(y.d, fd({ ...valido, confirmo: "" }));
    ok(!res.ok && y.log.length === 0, "marcar enviado sin confirmar la casilla: no llama a la base");
  }
  for (const [p, g] of [["<script>", "ABC123"], ["DHL", "<b>x</b>"], ["DHL", "x"], ["", "ABC123"], ["DHL\nBcc: x@y.z", "ABC123"]]) {
    const y = depsPedido(ADMIN);
    const res = await marcarEnviadoCon(y.d, fd({ ...valido, paqueteria: p, guia: g }));
    ok(!res.ok && y.log.length === 0, `paquetería/guía inválidas (${JSON.stringify(p)}, ${JSON.stringify(g)}): no llama a la base`);
  }
  {
    const y = depsPedido(ADMIN, "enviado");
    const res = await marcarEnviadoCon(y.d, fd(valido));
    ok(res.ok && y.log.length === 2 && y.log[1] === `correo:${PID}`, "enviado: llama a admin_marcar_enviado y programa el correo de envío");
  }
  for (const resp of ["ya_enviado", "no_pagado", "en_revision", "pago_no_aprobado", "no_existe", "error"]) {
    const y = depsPedido(ADMIN, resp);
    const res = await marcarEnviadoCon(y.d, fd(valido));
    ok(!res.ok && !y.log.some((l) => l.startsWith("correo")), `${resp}: mensaje de error y SIN correo`);
  }
  {
    const y = depsPedido(ADMIN, "corregida");
    const res = await corregirGuiaCon(y.d, fd(valido));
    ok(res.ok && !y.log.some((l) => l.startsWith("correo")), "corregir guía: sin correo nuevo");
  }
  {
    const y = depsPedido(ADMIN, "resuelto");
    const res = await resolverRevisionCon(y.d, fd({ pedido: PID, nota: "Reembolsado en MP" }));
    ok(res.ok && y.log.at(-1) === `correo:${PID}`, "resolver revisión: programa el correo de envío (la base decide si aplica)");
  }
  {
    const y = depsPedido(null);
    const res = await reenviarCorreoEnvioCon(y.d, fd({ pedido: PID }));
    ok(!res.ok && res.error === "No autorizado." && y.log.length === 0, "reenviar correo sin admin: No autorizado y no programa nada");
  }
  {
    const y = depsPedido(ADMIN);
    const res = await reenviarCorreoEnvioCon(y.d, fd({ pedido: "x" }));
    ok(!res.ok && y.log.length === 0, "reenviar correo con id inválido: no programa nada");
  }
  {
    const y = depsPedido(ADMIN, "resuelto");
    const res = await resolverRevisionCon(y.d, fd({ pedido: PID, nota: "no" }));
    ok(!res.ok && y.log.length === 0, "resolver con nota de 2 caracteres: no llama a la base");
  }

  // ── Cancelar pedido pagado (0009) ─────────────────────────────────────
  {
    const y = depsPedido(null);
    const res = await cancelarPagadoCon(y.d, fd({ pedido: PID, motivo: "Cliente se arrepintió", confirmo: "si" }));
    ok(!res.ok && res.error === "No autorizado." && y.log.length === 0, "cancelar pagado sin admin: No autorizado y no llama a la base");
  }
  {
    const y = depsPedido(ADMIN, "cancelado");
    const res = await cancelarPagadoCon(y.d, fd({ pedido: PID, motivo: "Cliente se arrepintió" }));
    ok(!res.ok && /reembolso/.test(res.error) && y.log.length === 0, "cancelar pagado sin la casilla del reembolso: no llama a la base");
  }
  {
    const y = depsPedido(ADMIN, "cancelado");
    const res = await cancelarPagadoCon(y.d, fd({ pedido: PID, motivo: "no", confirmo: "si" }));
    ok(!res.ok && y.log.length === 0, "cancelar pagado con motivo de 2 caracteres: no llama a la base");
  }
  {
    const y = depsPedido(ADMIN, "cancelado");
    const res = await cancelarPagadoCon(y.d, fd({ pedido: PID, motivo: "Cliente se arrepintió", confirmo: "si" }));
    ok(res.ok && y.log.length === 1 && y.log[0].startsWith("admin_cancelar_pedido_pagado:") && !y.log.some((l) => l.startsWith("correo")),
      "cancelar pagado: llama a admin_cancelar_pedido_pagado y no manda correos");
  }
  for (const resp of ["ya_cancelado", "ya_enviado", "no_pagado", "no_existe", "error"]) {
    const y = depsPedido(ADMIN, resp);
    const res = await cancelarPagadoCon(y.d, fd({ pedido: PID, motivo: "Cliente se arrepintió", confirmo: "si" }));
    ok(!res.ok, `cancelar pagado con respuesta ${resp}: mensaje de error`);
  }

  // ── Correo de envío ───────────────────────────────────────────────────
  const c = armarCorreoEnvio({ id: PID, numero: 12, paqueteria: "DHL <b>&</b>", guia: '"><img src=x>' }, "https://tienda.example", false);
  ok(c.html.includes("DHL &lt;b&gt;&amp;&lt;/b&gt;") && c.html.includes("&quot;&gt;&lt;img src=x&gt;") && !c.html.includes("<img"), "correo de envío: paquetería y guía escapadas");
  // El único correo permitido es el de contacto de la TIENDA (pie del correo).
  const sinContactoTienda = (c.html + c.texto).replaceAll(String(NEGOCIO.correoContacto), "");
  ok(!/@|tel[eé]fono|calle|colonia/i.test(sinContactoTienda), "correo de envío: sin correo, teléfono ni dirección (solo el contacto de la tienda)");
  ok(!/checkout\/resultado|<a /.test(c.html + c.texto), "correo de envío: sin enlace a la página de pago");
  {
    const l2: string[] = [];
    const df: DependenciasCorreoEnvio = {
      configurado: () => true,
      reclamar: async () => true,
      marcar: async () => { l2.push("marcar"); return true; },
      liberar: async () => { l2.push("liberar"); return true; },
      datos: async () => ({ id: PID, email: "c@example.com", numero: 12, paqueteria: "DHL", guia: "ABC123" }),
      enviar: async () => "error",
      destinatario: (e) => ({ para: e, redirigido: false }),
      sitio: () => "https://tienda.example",
    };
    const ce = console.error; console.error = () => {};
    const rf = await enviarCorreoEnvio(PID, df);
    console.error = ce;
    ok(rf === "error" && l2.join(",") === "liberar", "correo de envío fallido: se libera (se puede reintentar), no se marca");
  }
  const log: string[] = [];
  const de: DependenciasCorreoEnvio = {
    configurado: () => true,
    reclamar: async () => { log.push("reclamar"); return log.filter((l) => l === "reclamar").length === 1; },
    marcar: async () => { log.push("marcar"); return true; },
    liberar: async () => { log.push("liberar"); return true; },
    datos: async () => ({ id: PID, email: "c@example.com", numero: 12, paqueteria: "DHL", guia: "ABC123" }),
    enviar: async (d) => { log.push(`enviar:${d.llaveIdempotencia}`); return "enviado"; },
    destinatario: (e) => ({ para: e, redirigido: false }),
    sitio: () => "https://tienda.example",
  };
  const r1 = await enviarCorreoEnvio(PID, de);
  const r2 = await enviarCorreoEnvio(PID, de);
  ok(r1 === "enviado" && r2 === "omitido" && log.filter((l) => l.startsWith("enviar")).length === 1 && log.includes(`enviar:pedido-envio-${PID}`),
    "correo de envío: una sola vez (reclamo) con llave pedido-envio-<id>");

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
