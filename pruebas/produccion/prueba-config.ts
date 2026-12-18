// Prueba de "listo para producción" de next.config.ts (sin red ni base).
// Uso: node pruebas/correr.cjs pruebas/produccion/prueba-config.ts
//
// - Las imágenes permitidas (remotePatterns) y la CSP (img-src) salen SOLO de
//   NEXT_PUBLIC_SUPABASE_URL: con dos proyectos distintos, cada uno ve el suyo
//   y nunca el otro. connect-src es solo 'self' (el navegador no habla con
//   Supabase directamente).
// - Ningún archivo de src/ ni la configuración tiene escrito un proyecto de
//   Supabase, localhost ni 127.0.0.1.
// - HSTS solo en producción de Vercel; sin allowedDevOrigins fuera de desarrollo.

import fs from "node:fs";
import path from "node:path";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

const raiz = path.resolve(__dirname, "../..");
type Cabecera = { key: string; value: string };
type Config = {
  images?: { remotePatterns?: URL[] };
  allowedDevOrigins?: string[];
  headers?: () => Promise<{ source: string; headers: Cabecera[] }[]>;
};

async function cargar(env: Record<string, string | undefined>): Promise<Config> {
  const antes = { ...process.env };
  Object.assign(process.env, env);
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  // jiti: carga una copia nueva del archivo cada vez (sin caché).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const jiti = require(path.join(raiz, "node_modules/jiti"))(__filename, { moduleCache: false, fsCache: false });
  const mod = jiti(path.join(raiz, "next.config.ts"));
  const config: Config = mod.default ?? mod;
  const cabeceras = config.headers ? await config.headers() : [];
  process.env = antes;
  return { ...config, headers: async () => cabeceras };
}

function csp(cabeceras: { headers: Cabecera[] }[]): string {
  return cabeceras[0]?.headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
}

async function main() {
  const A = "https://proyectoproduccion.supabase.co";
  const B = "https://otroproyecto.supabase.co";

  const a = await cargar({ NEXT_PUBLIC_SUPABASE_URL: A, NODE_ENV: "production", VERCEL_ENV: "production", VERCEL: "1" });
  const b = await cargar({ NEXT_PUBLIC_SUPABASE_URL: B, NODE_ENV: "production", VERCEL_ENV: "preview", VERCEL: "1" });
  const cabA = await a.headers!();
  const cabB = await b.headers!();

  const patronesA = (a.images?.remotePatterns ?? []).map(String);
  const patronesB = (b.images?.remotePatterns ?? []).map(String);
  ok(patronesA.length === 1 && patronesA[0] === `${A}/storage/v1/object/public/productos/**`,
    "remotePatterns: solo el bucket productos del proyecto de NEXT_PUBLIC_SUPABASE_URL");
  ok(patronesB.length === 1 && patronesB[0].startsWith(B) && !patronesB[0].includes("proyectoproduccion"),
    "remotePatterns cambia con la variable (otro proyecto, otro patrón)");

  const cspA = csp(cabA), cspB = csp(cabB);
  const imgA = /img-src ([^;]+)/.exec(cspA)?.[1] ?? "";
  ok(imgA.includes(A) && !imgA.includes("otroproyecto") && !cspB.includes("proyectoproduccion"),
    "CSP img-src: solo el proyecto de la variable");
  ok(/connect-src 'self'(;|$)/.test(cspA), "CSP connect-src: solo 'self' (sin Supabase ni otros dominios)");
  ok(cabA[0].headers.some((h) => h.key === "Strict-Transport-Security") && !cabB[0].headers.some((h) => h.key === "Strict-Transport-Security"),
    "HSTS solo en la producción de Vercel");
  ok(a.allowedDevOrigins === undefined, "fuera de desarrollo no hay allowedDevOrigins");

  const sinVariable = await cargar({ NEXT_PUBLIC_SUPABASE_URL: undefined, NODE_ENV: "production" });
  ok((sinVariable.images?.remotePatterns ?? []).length === 0 && !/supabase/.test(csp(await sinVariable.headers!())),
    "sin NEXT_PUBLIC_SUPABASE_URL: ningún proyecto permitido (no hay respaldo escrito)");

  // Nada escrito a mano en el código ni la configuración.
  const archivos = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? archivos(p) : /\.(ts|tsx|mjs|js|json)$/.test(e.name) ? [p] : [];
    });
  const revisar = [...archivos(path.join(raiz, "src")), path.join(raiz, "next.config.ts"), path.join(raiz, "package.json")];
  const hallazgos = revisar.filter((f) => {
    const t = fs.readFileSync(f, "utf8");
    return /[a-z0-9]{20}\.supabase\.co|localhost|127\.0\.0\.1/.test(t);
  }).map((f) => path.relative(raiz, f));
  ok(hallazgos.length === 0, `src/ y la configuración sin proyectos de Supabase, localhost ni 127.0.0.1${hallazgos.length ? ": " + hallazgos.join(", ") : ""}`);

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
