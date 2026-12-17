// Prueba de "nombre de la marca en un solo lugar" (src/config/marca.ts) y de
// los datos del negocio (src/config/negocio.ts). Datos falsos, sin red ni base.
// Uso: node pruebas/correr.cjs pruebas/marca/prueba-marca.ts
//
// 1. Nadie más escribe el nombre a mano: en src/ el nombre actual solo
//    aparece en src/config/marca.ts.
// 2. Cambiar MARCA.nombre cambia el nombre en los correos (asunto, texto y
//    HTML), en la descripción de la orden de Mercado Pago, en los títulos,
//    en el texto de tienda independiente, en el pie y en el emblema.
// 3. El carrito del navegador sobrevive al cambio de nombre (clave neutral y
//    migración desde las claves viejas) y la cookie del pedido es neutral.
// 4. negocio.ts: los datos pendientes se detectan, los correos los omiten y
//    aparecen en cuanto se llenan.

import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MARCA, textoIndependiente, textoIndependienteLegal, tituloPagina, urlPublicaSitio } from "@/config/marca";
import { datosPendientes, NEGOCIO, type Negocio } from "@/config/negocio";
import { CLAVE_CARRITO, CLAVES_ANTERIORES, migrarCarrito } from "@/lib/carrito/almacen";
import { armarCorreoEnvio } from "@/lib/correo/aviso-envio";
import { armarCorreoPago } from "@/lib/correo/confirmacion-pago";
import { armarCorreoProceso } from "@/lib/correo/pago-en-proceso";
import { descripcionOrden } from "@/lib/mercadopago/api";
import { COOKIE_PEDIDO } from "@/lib/pedidos/nombre-cookie";
import { Emblema } from "@/components/emblema";
import { SiteFooter } from "@/components/site-footer";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

const raiz = path.resolve(__dirname, "../..");
const ORIGINAL = MARCA.nombre;
const NUEVO = "Tienda Renombrada Prueba";
const PID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const pedido = {
  id: PID, numero: 7, estado: "pagado", subtotalCentavos: 1000, envioCentavos: 15000, totalCentavos: 16000,
  items: [{ slug: "x", nombre: "Caja", tipo: "producto_sellado", cantidad: 1, precioUnitarioCentavos: 1000, subtotalCentavos: 1000 }],
} as never;

function archivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? archivos(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

function todoLoQueVeElCliente(): string {
  const c1 = armarCorreoPago(pedido, "https://t.example", false);
  const c2 = armarCorreoProceso({ id: PID, numero: 7 }, "https://t.example", false);
  const c3 = armarCorreoEnvio({ id: PID, numero: 7, paqueteria: "DHL", guia: "ABC123" }, "https://t.example", false);
  return [
    c1.asunto, c1.texto, c1.html, c2.asunto, c2.texto, c2.html, c3.asunto, c3.texto, c3.html,
    descripcionOrden(7), tituloPagina("Catálogo"), textoIndependiente(), textoIndependienteLegal(),
    renderToStaticMarkup(createElement(SiteFooter)),
    renderToStaticMarkup(createElement(Emblema, { conNombre: true })),
  ].join("\n");
}

function main() {
  // ── 1. El nombre solo está en marca.ts ─────────────────────────────────
  const conNombre = archivos(path.join(raiz, "src"))
    .filter((f) => !f.endsWith(path.join("src", "config", "marca.ts")))
    .filter((f) => fs.readFileSync(f, "utf8").includes(ORIGINAL))
    .map((f) => path.relative(raiz, f));
  ok(conNombre.length === 0, `el nombre "${ORIGINAL}" no está escrito a mano fuera de src/config/marca.ts${conNombre.length ? ": " + conNombre.join(", ") : ""}`);

  // ── 2. Cambiar el nombre lo cambia en todo lo que ve el cliente ───────
  const antes = todoLoQueVeElCliente();
  ok(antes.includes(ORIGINAL), "con el nombre actual: los textos lo muestran");
  MARCA.nombre = NUEVO;
  try {
    const despues = todoLoQueVeElCliente();
    ok(!despues.includes(ORIGINAL), "con otro nombre: ya no aparece el anterior en correos, Mercado Pago, títulos, pie ni emblema");
    const c1 = armarCorreoPago(pedido, "https://t.example", false);
    const c2 = armarCorreoProceso({ id: PID, numero: 7 }, "https://t.example", false);
    const c3 = armarCorreoEnvio({ id: PID, numero: 7, paqueteria: "DHL", guia: "ABC123" }, "https://t.example", false);
    ok([c1, c2, c3].every((c) => c.asunto.startsWith(`${NUEVO}:`) && c.texto.includes(NUEVO) && c.html.includes(NUEVO)),
      "los 3 correos (pago, en proceso, envío): asunto, texto y HTML con el nombre nuevo");
    ok(descripcionOrden(1094) === `${NUEVO} · Pedido #1094`, "orden de Mercado Pago: descripción con el nombre nuevo");
    ok(tituloPagina("Catálogo") === `Catálogo | ${NUEVO}`, "títulos de página con el nombre nuevo");
    ok(renderToStaticMarkup(createElement(SiteFooter)).includes(`© ${NUEVO}`), "pie de página con el nombre nuevo");
    ok(renderToStaticMarkup(createElement(Emblema, { conNombre: true })).includes(`aria-label="${NUEVO}"`)
       && renderToStaticMarkup(createElement(Emblema)).includes('aria-hidden="true"'),
      "emblema: nombre accesible con el nombre nuevo (y decorativo por omisión)");
  } finally {
    MARCA.nombre = ORIGINAL;
  }

  // Dominio de respaldo para robots y sitemap.
  const envAntes = process.env.NEXT_PUBLIC_SITE_URL;
  const dominioAntes = MARCA.dominio;
  delete process.env.NEXT_PUBLIC_SITE_URL;
  MARCA.dominio = "tienda-nueva.mx";
  ok(urlPublicaSitio() === "https://tienda-nueva.mx", "sin NEXT_PUBLIC_SITE_URL: robots y sitemap usan el dominio de la marca");
  process.env.NEXT_PUBLIC_SITE_URL = "https://vista-previa.example/";
  ok(urlPublicaSitio() === "https://vista-previa.example", "con NEXT_PUBLIC_SITE_URL: manda la variable del ambiente");
  MARCA.dominio = dominioAntes;
  if (envAntes === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = envAntes;

  // ── 3. Carrito y cookie neutrales ──────────────────────────────────────
  const almacen = (inicial: Record<string, string>) => {
    const m = new Map(Object.entries(inicial));
    return {
      m,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };
  const nombreMin = ORIGINAL.toLowerCase();
  ok(!CLAVE_CARRITO.includes(nombreMin) && !COOKIE_PEDIDO.includes(nombreMin),
    `clave del carrito ("${CLAVE_CARRITO}") y cookie ("${COOKIE_PEDIDO}") sin el nombre de la tienda`);
  let a = almacen({ "pokemart.carrito.v1": '{"v":1,"lineas":[]}' });
  ok(migrarCarrito(a) === '{"v":1,"lineas":[]}' && a.m.get(CLAVE_CARRITO) === '{"v":1,"lineas":[]}' && !a.m.has("pokemart.carrito.v1"),
    "carrito guardado con el nombre anterior: se mueve a la clave neutral y se borra la vieja");
  a = almacen({ "holo.carrito.v1": "H" });
  ok(migrarCarrito(a) === "H" && a.m.get(CLAVE_CARRITO) === "H" && a.m.size === 1, "carrito del primer nombre (Holo): también se migra");
  a = almacen({ [CLAVE_CARRITO]: "N", "pokemart.carrito.v1": "V" });
  ok(migrarCarrito(a) === "N" && a.m.get("pokemart.carrito.v1") === "V", "si ya hay carrito en la clave neutral, manda ese");
  ok(migrarCarrito(almacen({})) === null && CLAVES_ANTERIORES.length >= 2, "sin carrito: null");

  // ── 4. Datos del negocio ───────────────────────────────────────────────
  const pendientes = datosPendientes();
  ok(pendientes.length === Object.keys(NEGOCIO).length, `todos los datos del negocio siguen pendientes (${pendientes.length})`);
  const sinContacto = armarCorreoPago(pedido, "https://t.example", false).texto;
  ok(!sinContacto.includes("PENDIENTE") && !sinContacto.includes("Dudas"), "correo con datos pendientes: no muestra [PENDIENTE] ni contacto");
  const original = { ...NEGOCIO };
  Object.assign(NEGOCIO, { correoContacto: "hola@tienda.example", whatsapp: "5512345678" } satisfies Partial<Negocio>);
  try {
    const c = armarCorreoPago(pedido, "https://t.example", false);
    ok(c.texto.includes("¿Dudas? Escríbenos a hola@tienda.example o por WhatsApp al 5512345678.")
       && c.html.includes("hola@tienda.example"),
      "al llenar correo y WhatsApp en negocio.ts, los correos los muestran");
    ok(renderToStaticMarkup(createElement(SiteFooter)).includes("mailto:hola@tienda.example")
       && renderToStaticMarkup(createElement(SiteFooter)).includes("https://wa.me/525512345678"),
      "y el pie de página también");
    ok(datosPendientes().length === pendientes.length - 2, "datosPendientes ya no los cuenta");
  } finally {
    Object.assign(NEGOCIO, original);
  }

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
