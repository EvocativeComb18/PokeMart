// Revisión antes de lanzar: lista TODO lo que sigue [PENDIENTE].
//
// Uso:   node pruebas/correr.cjs pruebas/prelanzamiento.ts
// Corre solo antes de cada `npm run build` (script "prebuild" de package.json):
// - En la producción de Vercel (VERCEL_ENV=production): si falta algo, imprime
//   la lista en grande y el build FALLA (la tienda no se publica con datos
//   legales incompletos).
// - En cualquier otro lado (tu Mac, vistas previas): imprime la lista como
//   aviso y el build sigue.
// - Con --estricto: falla en cualquier ambiente si falta algo.
//
// Qué revisa:
// 1. src/config/negocio.ts: cada dato que siga como pendiente(...).
// 2. src/config/marca.ts: el dominio.
// 3. Las páginas y los componentes: cada <Pendiente>…</Pendiente> escrito a
//    mano (decisiones legales a revisar con una persona abogada).
// 4. /terminos y /privacidad: si siguen como borrador (noindex).
// 5. La política de devoluciones: si sigue como BORRADOR.
// 6. Solo en producción (VERCEL_ENV=production o --estricto):
//    NEXT_PUBLIC_SITE_URL debe ser exactamente https://<MARCA.dominio>.

import fs from "node:fs";
import path from "node:path";
import { dominioValido, MARCA, urlPublicaSitio } from "@/config/marca";
import { datosPendientes, esPendiente, NEGOCIO, valor } from "@/config/negocio";

const raiz = path.resolve(__dirname, "..");

function archivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? archivos(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

export function revisarPrelanzamiento(produccion = false): string[] {
  const faltan: string[] = [];

  for (const [campo, descripcion] of datosPendientes()) {
    faltan.push(`src/config/negocio.ts → ${campo}: ${descripcion}`);
  }
  if (!MARCA.dominio) faltan.push("src/config/marca.ts → dominio: dominio definitivo de la tienda");
  else if (!dominioValido(MARCA.dominio)) faltan.push("src/config/marca.ts → dominio: formato inválido (sin https:// ni barra, por ejemplo pokemart.com.mx)");
  else if (produccion && urlPublicaSitio() !== `https://${MARCA.dominio}`) {
    faltan.push(`Vercel (Production) → NEXT_PUBLIC_SITE_URL debe ser https://${MARCA.dominio} y es "${urlPublicaSitio() ?? "(vacía o inválida)"}"`);
  }
  // El correo de contacto (reply_to de los correos, pie y páginas) debe ser
  // del dominio de la tienda: si no, las respuestas de los clientes irían a
  // un buzón que la tienda no controla.
  const contacto = valor(NEGOCIO.correoContacto);
  if (contacto && dominioValido(MARCA.dominio) && !contacto.toLowerCase().endsWith(`@${MARCA.dominio}`)) {
    faltan.push(`src/config/negocio.ts → correoContacto (${contacto}) no es del dominio ${MARCA.dominio}`);
  }
  if (esPendiente(NEGOCIO.casosDevolucion)) {
    faltan.push("src/components/politica-devoluciones.tsx → la política de devoluciones se muestra como BORRADOR pendiente de revisión legal");
  }

  for (const archivo of [...archivos(path.join(raiz, "src/app")), ...archivos(path.join(raiz, "src/components"))]) {
    const texto = fs.readFileSync(archivo, "utf8");
    const relativo = path.relative(raiz, archivo);
    for (const m of texto.matchAll(/<Pendiente>([\s\S]*?)<\/Pendiente>/g)) {
      // El componente que muestra los datos de negocio.ts (ya contados
      // arriba), no un texto pendiente escrito a mano.
      if (m[1].trim() === "{dato.descripcion}" && relativo === path.join("src", "components", "legal.tsx")) continue;
      const linea = texto.slice(0, m.index).split("\n").length;
      faltan.push(`${relativo}:${linea} → ${m[1].replace(/\s+/g, " ").trim()}`);
    }
    if (/\/(terminos|privacidad)\/page\.tsx$/.test(archivo) && /robots:\s*\{\s*index:\s*false/.test(texto)) {
      faltan.push(`${relativo} → sigue como BORRADOR (noindex y aviso amarillo): quitarlo solo cuando Fernando lo diga`);
    }
  }
  return faltan;
}

function main() {
  const estricto = process.argv.includes("--estricto");
  const produccion = process.env.VERCEL_ENV === "production";
  const faltan = revisarPrelanzamiento(produccion || estricto);

  if (faltan.length === 0) {
    console.log("[prelanzamiento] OK: no queda ningún dato [PENDIENTE].");
    return;
  }

  const raya = "═".repeat(72);
  const salida = produccion || estricto ? console.error : console.warn;
  salida(`\n${raya}`);
  salida(`  ⚠️  FALTAN ${faltan.length} DATOS [PENDIENTE] ANTES DE LANZAR LA TIENDA`);
  salida(raya);
  for (const f of faltan) salida(`  - ${f}`);
  salida(raya);
  if (produccion || estricto) {
    salida("  Build DETENIDO: llena los datos (src/config/negocio.ts) y vuelve a desplegar.\n");
    process.exit(1);
  }
  salida("  (Aviso: fuera de producción el build sigue.)\n");
}

if (process.argv[2]?.endsWith("prelanzamiento.ts")) main();
