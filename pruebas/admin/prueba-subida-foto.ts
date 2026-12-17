// Pruebas locales de la subida de fotos por HTTP (Route Handler
// POST /admin/fotos/subir) con datos FALSOS (sin red ni base).
// Uso: node pruebas/correr.cjs pruebas/admin/prueba-subida-foto.ts

import fs from "node:fs";
import path from "node:path";
import type { DependenciasFotos } from "@/lib/admin/fotos-producto";
import { manejarSubidaFoto, MAX_BYTES_PETICION_FOTO, type PeticionFoto } from "@/lib/admin/subida-foto-http";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://proyecto.supabase.co";
const ADMIN = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "a@example.com" };
const PID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FECHA = "2026-12-14T09:00:00.123456+00:00";
const SITIO = "https://tienda.example";
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);

function deps(admin: typeof ADMIN | null = ADMIN) {
  const log: string[] = [];
  const d: DependenciasFotos = {
    verificarAdmin: async () => { log.push("admin"); return admin; },
    obtenerProducto: async () => ({ fotos: [], updated_at: FECHA }),
    subirArchivo: async (n) => { log.push(`subir:${n}`); return true; },
    borrarArchivo: async () => {},
    actualizarFotos: async () => ({ ok: true, id: PID }),
    nuevoNombre: () => "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  };
  return { d, log };
}

function formulario(bytes: Uint8Array = JPG): FormData {
  const f = new FormData();
  f.set("id", PID);
  f.set("actualizado_en", FECHA);
  f.set("foto", new File([new Uint8Array(bytes)], "foto.jpg", { type: "image/jpeg" }));
  return f;
}

function peticion(o: Partial<PeticionFoto> & { leido?: { v: boolean } } = {}): PeticionFoto {
  return {
    origen: SITIO,
    origenesSitio: [SITIO],
    largo: "2048",
    leerFormulario: async () => { if (o.leido) o.leido.v = true; return formulario(); },
    ...o,
  };
}

async function main() {
  // 1. Origen distinto o sin Origin: 403 y NO se revisa admin ni se lee el cuerpo.
  for (const origen of ["https://otro-sitio.example", null, "null", "http://tienda.example"]) {
    const x = deps(); const leido = { v: false };
    const r = await manejarSubidaFoto(peticion({ origen, leido }), x.d);
    ok(r.status === 403 && !r.cuerpo.ok && x.log.length === 0 && !leido.v, `origen ${JSON.stringify(origen)}: 403, sin leer el cuerpo`);
  }

  // 2. Sin admin: 401 y no se lee el cuerpo.
  {
    const x = deps(null); const leido = { v: false };
    const r = await manejarSubidaFoto(peticion({ leido }), x.d);
    ok(r.status === 401 && !leido.v && !x.log.some((l) => l.startsWith("subir")), "sin admin: 401, sin leer el cuerpo ni subir");
  }

  // 3. Tamaño: sin Content-Length (411), demasiado grande (413), raro (411).
  {
    const x = deps(); const leido = { v: false };
    let r = await manejarSubidaFoto(peticion({ largo: null, leido }), x.d);
    ok(r.status === 411 && !leido.v, "sin Content-Length: 411, sin leer el cuerpo");
    r = await manejarSubidaFoto(peticion({ largo: String(MAX_BYTES_PETICION_FOTO + 1), leido }), x.d);
    ok(r.status === 413 && !leido.v && !r.cuerpo.ok && r.cuerpo.error.includes("4 MB"), "más de 4 MB + 64 KB declarados: 413 con mensaje claro");
    r = await manejarSubidaFoto(peticion({ largo: "-5", leido }), x.d);
    ok(r.status === 411 && !leido.v, "Content-Length inválido: 411");
  }

  // 4. Cuerpo ilegible: 400.
  {
    const x = deps();
    const r = await manejarSubidaFoto(peticion({ leerFormulario: async () => { throw new Error("roto"); } }), x.d);
    ok(r.status === 400 && !r.cuerpo.ok, "formulario ilegible: 400");
  }

  // 5. Todo bien: sube como uuid.jpg y responde a dónde volver; admin se revisa UNA vez.
  {
    const x = deps();
    const r = await manejarSubidaFoto(peticion(), x.d);
    ok(r.status === 200 && r.cuerpo.ok && r.cuerpo.destino === `/admin/productos/${PID}?aviso=foto_subida`
       && x.log.filter((l) => l === "admin").length === 1 && x.log.includes("subir:cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg"),
      "JPG válido: 200, uuid.jpg, destino del producto y una sola consulta de admin");
  }

  // 6. Un SVG pasa las revisiones HTTP pero lo rechaza subirFotoCon por los bytes.
  {
    const x = deps();
    const svg = new Uint8Array(Buffer.from("<svg><script>alert(1)</script></svg>"));
    const silencio = console.info; console.info = () => {};
    const r = await manejarSubidaFoto(peticion({ leerFormulario: async () => formulario(svg) }), x.d);
    console.info = silencio;
    ok(r.status === 400 && !r.cuerpo.ok && !x.log.some((l) => l.startsWith("subir")), "SVG: 400 y no se sube");
  }

  // 7. Configuración: las Server Actions ya no aceptan 4.5 MB y subir foto no es Server Action.
  {
    const raiz = path.resolve(__dirname, "../..");
    const config = fs.readFileSync(path.join(raiz, "next.config.ts"), "utf8");
    const acciones = fs.readFileSync(path.join(raiz, "src/app/admin/productos/fotos-acciones.ts"), "utf8");
    const limite = /bodySizeLimit:\s*"(\d+)kb"/.exec(config);
    ok(!!limite && Number(limite[1]) <= 256 && !config.includes('"4.5mb"'), `bodySizeLimit de las Server Actions: ${limite?.[1] ?? "?"} KB (antes 4.5 MB)`);
    ok(!/export async function subirFoto\b/.test(acciones) && !acciones.includes("subirFotoCon"), "subir foto ya no es una Server Action");
  }

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
