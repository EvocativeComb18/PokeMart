// Pruebas locales del envío gratis (0014) con datos FALSOS, sin red ni base.
// Uso: node pruebas/correr.cjs pruebas/carrito/prueba-envio-gratis.ts
//
// La regla de calcularEnvio() debe ser la MISMA que crear_pedido en la 0014
// (subtotal >= monto -> envío 0; si no, la tarifa). La base la prueba
// supabase/pruebas/0014_prueba.sql; aquí se prueba el lado del carrito.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { LineaEnvio } from "@/components/carrito/linea-envio";
import { textoEnvio } from "@/lib/dinero";
import { calcularEnvio, ENVIO_FIJO_CENTAVOS } from "@/lib/envio";
import { interpretarMonto } from "@/lib/envio-gratis";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

ok(igual(calcularEnvio(9000, true, null), { envioCentavos: ENVIO_FIJO_CENTAVOS, gratis: false, faltanCentavos: null }),
  "sin monto (null): tarifa normal y sin \"te faltan\"");
ok(igual(calcularEnvio(9000, true, 9000), { envioCentavos: 0, gratis: true, faltanCentavos: null }),
  "subtotal igual al monto: gratis (igual que crear_pedido)");
ok(igual(calcularEnvio(8999, true, 9000), { envioCentavos: ENVIO_FIJO_CENTAVOS, gratis: false, faltanCentavos: 1 }),
  "un centavo abajo: tarifa y faltan $0.01");
ok(igual(calcularEnvio(150000, true, 9000), { envioCentavos: 0, gratis: true, faltanCentavos: null }), "muy por arriba: gratis");
ok(igual(calcularEnvio(0, false, 9000), { envioCentavos: 0, gratis: false, faltanCentavos: null }),
  "carrito vacío: 0, pero no se anuncia como \"gratis\"");

ok(interpretarMonto(150000) === 150000 && interpretarMonto(null) === null && interpretarMonto(0) === null
   && interpretarMonto(-5) === null && interpretarMonto("150000") === null && interpretarMonto(1.5) === null
   && interpretarMonto({}) === null, "monto de la base: solo enteros positivos; lo demás = sin envío gratis");

const html = (p: Parameters<typeof LineaEnvio>[0]) => renderToStaticMarkup(createElement("dl", null, createElement(LineaEnvio, p)));
const conFalta = html({ envioCentavos: 15000, envioGratis: false, faltanParaEnvioGratisCentavos: 35050 });
ok(conFalta.includes("$150.00") && conFalta.includes("Te faltan $350.50 para envío gratis."), "carrito/checkout: tarifa y \"Te faltan $X para envío gratis\"");
const gratis = html({ envioCentavos: 0, envioGratis: true, faltanParaEnvioGratisCentavos: null });
ok(gratis.includes("Gratis") && !gratis.includes("Te faltan"), "carrito/checkout: \"Gratis\" sin \"te faltan\"");
const sinPromo = html({ envioCentavos: 15000, envioGratis: false, faltanParaEnvioGratisCentavos: null });
ok(!sinPromo.includes("Te faltan") && !sinPromo.includes("Gratis"), "sin envío gratis configurado: solo la tarifa");
ok(textoEnvio(0) === "Gratis" && textoEnvio(15000) === "$150.00", "correo y resultado: envío 0 = \"Gratis\"");

// Una sola fuente de verdad: ningún monto de envío gratis escrito en el código.
const raiz = path.resolve(__dirname, "../..");
const archivos = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? archivos(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
const escritos = archivos(path.join(raiz, "src")).filter((f) => /ENVIO_GRATIS_DESDE|envioGratisDesde\s*[:=]\s*\d/.test(fs.readFileSync(f, "utf8")));
ok(escritos.length === 0, "el monto de envío gratis no está escrito en el código (solo en la base)");
const cotizar = fs.readFileSync(path.join(raiz, "src/lib/carrito/cotizar.ts"), "utf8");
ok(cotizar.includes("calcularEnvio(") && cotizar.includes("leerEnvioGratisDesde"), "cotizarCarrito usa la regla y el monto de la base");

console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
process.exit(fallas ? 1 : 0);
