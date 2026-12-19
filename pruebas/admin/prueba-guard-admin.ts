// Pruebas locales del panel de admin con datos FALSOS (sin red ni base):
// - comprobarAdmin: sin sesión, sesión sin rol admin, errores, admin.
// - guardarProductoCon: sin admin NO lee ni escribe nada; con admin valida
//   y solo entonces escribe.
// - validarProducto: reglas iguales a los CHECK de 0002.
// Uso: node pruebas/correr.cjs pruebas/admin/prueba-guard-admin.ts

import { comprobarAdmin, type ClienteAuth } from "@/lib/admin/guard";
import { guardarProductoCon, type DependenciasGuardar } from "@/lib/admin/guardar-producto";
import { slugDesdeNombre, validarProducto } from "@/lib/admin/validar-producto";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

function cliente(o: { usuario?: { id: string; email?: string } | null; errorUser?: boolean; lanzaUser?: boolean; esAdmin?: unknown; errorRpc?: boolean; lanzaRpc?: boolean }): ClienteAuth & { rpcLlamado: number } {
  const c = {
    rpcLlamado: 0,
    auth: {
      getUser: async () => {
        if (o.lanzaUser) throw new Error("red");
        return { data: { user: o.usuario ?? null }, error: o.errorUser ? { message: "x" } : null };
      },
      // Sesión ya verificada con el código (las pruebas de MFA están en prueba-mfa.ts).
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal2", nextLevel: "aal2" }, error: null }) },
    },
    rpc: async () => {
      c.rpcLlamado++;
      if (o.lanzaRpc) throw new Error("red");
      return { data: o.esAdmin, error: o.errorRpc ? { code: "42501" } : null };
    },
  };
  return c;
}

const SIN_EXIGIR = { exigirFactor: false };
const ADMIN = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "admin@example.com" };
const ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}
const VALIDO = {
  nombre: "Caja Élite Mega Evolution",
  slug: "",
  tipo: "producto_sellado",
  edicion: "Mega Evolution",
  idioma: "Inglés",
  precio: "1,299.50",
  cantidad: "3",
  descripcion: "Caja sellada.",
};

function deps(admin: typeof ADMIN | null) {
  const llamadas = { insertar: 0, actualizar: 0 };
  const d: DependenciasGuardar = {
    verificarAdmin: async () => admin,
    insertar: async () => {
      llamadas.insertar++;
      return { ok: true, id: ID };
    },
    actualizar: async () => {
      llamadas.actualizar++;
      return { ok: true, id: ID };
    },
  };
  return { d, llamadas };
}

async function main() {
  // ── comprobarAdmin ────────────────────────────────────────────────────
  let c = cliente({ usuario: null });
  let r = await comprobarAdmin(c, SIN_EXIGIR);
  ok(r.estado === "sin_sesion" && c.rpcLlamado === 0, "sin sesión: sin_sesion (ni pregunta is_admin)");
  c = cliente({ errorUser: true, usuario: ADMIN });
  ok((await comprobarAdmin(c, SIN_EXIGIR)).estado === "sin_sesion", "token rechazado por Supabase Auth: sin_sesion");
  c = cliente({ lanzaUser: true });
  ok((await comprobarAdmin(c, SIN_EXIGIR)).estado === "sin_sesion", "Supabase Auth no responde: sin_sesion");
  c = cliente({ usuario: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }, esAdmin: false });
  ok((await comprobarAdmin(c, SIN_EXIGIR)).estado === "no_admin", "con sesión sin rol admin: no_admin");
  for (const raro of ["true", 1, null, undefined, { ok: true }]) {
    c = cliente({ usuario: ADMIN, esAdmin: raro });
    ok((await comprobarAdmin(c, SIN_EXIGIR)).estado === "no_admin", `is_admin devuelve ${JSON.stringify(raro)}: no_admin`);
  }
  c = cliente({ usuario: ADMIN, esAdmin: true, errorRpc: true });
  ok((await comprobarAdmin(c, SIN_EXIGIR)).estado === "no_admin", "is_admin con error: no_admin");
  c = cliente({ usuario: ADMIN, lanzaRpc: true });
  ok((await comprobarAdmin(c, SIN_EXIGIR)).estado === "no_admin", "is_admin no responde: no_admin");
  c = cliente({ usuario: ADMIN, esAdmin: true });
  r = await comprobarAdmin(c, SIN_EXIGIR);
  ok(r.estado === "admin" && r.admin.id === ADMIN.id, "admin: admin");

  // ── guardarProductoCon: sin admin no toca nada ────────────────────────
  for (const [nombre, adminFalso] of [["sin sesión o sin rol (null)", null]] as const) {
    const x = deps(adminFalso);
    const res = await guardarProductoCon(x.d, formulario(VALIDO));
    ok(!res.ok && res.error === "No autorizado." && x.llamadas.insertar === 0 && x.llamadas.actualizar === 0, `crear ${nombre}: No autorizado y 0 escrituras`);
    const res2 = await guardarProductoCon(x.d, formulario({ ...VALIDO, id: ID, actualizado_en: "2026-12-13T09:00:00.123456+00:00" }));
    ok(!res2.ok && res2.error === "No autorizado." && x.llamadas.actualizar === 0, `editar ${nombre}: No autorizado y 0 escrituras`);
  }
  {
    const x = deps(null);
    x.d.verificarAdmin = async () => { throw new Error("falla"); };
    const res = await guardarProductoCon(x.d, formulario(VALIDO));
    ok(!res.ok && res.error === "No autorizado." && x.llamadas.insertar === 0, "verificarAdmin lanza error: No autorizado y 0 escrituras");
  }
  {
    // Sin admin, ni siquiera revisa los campos (no hay pistas de validación).
    const x = deps(null);
    const res = await guardarProductoCon(x.d, formulario({ nombre: "" }));
    ok(!res.ok && !res.errores && !res.valores, "sin admin: no devuelve errores de campos ni valores");
  }

  // ── guardarProductoCon: con admin ─────────────────────────────────────
  {
    const x = deps(ADMIN);
    const res = await guardarProductoCon(x.d, formulario({ ...VALIDO, precio: "abc" }));
    ok(!res.ok && !!res.errores?.precio && x.llamadas.insertar === 0, "admin con precio inválido: no escribe");
  }
  {
    const x = deps(ADMIN);
    const res = await guardarProductoCon(x.d, formulario(VALIDO));
    ok(res.ok && res.creado && x.llamadas.insertar === 1, "admin con datos válidos: crea una vez");
  }
  {
    const x = deps(ADMIN);
    const res = await guardarProductoCon(x.d, formulario({ ...VALIDO, id: "no-es-uuid", actualizado_en: "2026-12-13T09:00:00Z" }));
    ok(!res.ok && x.llamadas.actualizar === 0 && x.llamadas.insertar === 0, "id que no es uuid: no escribe");
  }
  {
    const x = deps(ADMIN);
    const res = await guardarProductoCon(x.d, formulario({ ...VALIDO, id: ID, actualizado_en: "'; drop table productos;--" }));
    ok(!res.ok && x.llamadas.actualizar === 0, "actualizado_en con texto raro: no escribe");
  }
  {
    const x = deps(ADMIN);
    x.d.actualizar = async () => ({ ok: false, motivo: "cambio_concurrente" });
    const res = await guardarProductoCon(x.d, formulario({ ...VALIDO, id: ID, actualizado_en: "2026-12-13T09:00:00.123456+00:00" }));
    ok(!res.ok && /cambió mientras lo editabas/.test(res.error ?? ""), "producto cambiado mientras se editaba: aviso de recargar");
  }
  {
    const x = deps(ADMIN);
    x.d.insertar = async () => ({ ok: false, motivo: "slug_repetido" });
    const res = await guardarProductoCon(x.d, formulario(VALIDO));
    ok(!res.ok && !!res.errores?.slug, "slug repetido: error en el campo slug");
  }
  {
    const x = deps(ADMIN);
    x.d.insertar = async () => ({ ok: false, motivo: "no_autorizado" });
    const res = await guardarProductoCon(x.d, formulario(VALIDO));
    ok(!res.ok && res.error === "No autorizado.", "la base (RLS) rechaza: No autorizado");
  }

  // ── validarProducto ───────────────────────────────────────────────────
  let v = validarProducto(VALIDO);
  ok(v.ok && v.datos.precio_centavos === 129950 && v.datos.slug === "caja-elite-mega-evolution" && v.datos.estado === "Sellado" && v.datos.rareza === null && v.datos.activa === false,
    "sellado válido: precio en centavos, slug del nombre, estado Sellado, sin rareza, borrador");
  v = validarProducto({ ...VALIDO, tipo: "carta_suelta" });
  ok(!v.ok && !!v.errores.rareza && !!v.errores.estado, "carta suelta sin rareza ni estado: errores");
  v = validarProducto({ ...VALIDO, tipo: "carta_suelta", rareza: "Rara Holo", estado: "Near Mint" });
  ok(v.ok && v.datos.estado === "Near Mint" && v.datos.rareza === "Rara Holo", "carta suelta completa: válida");
  v = validarProducto({ ...VALIDO, tipo: "producto_sellado", rareza: "Rara", estado: "Mint" });
  ok(v.ok && v.datos.rareza === null && v.datos.estado === "Sellado", "sellado ignora rareza y estado enviados");
  v = validarProducto({ ...VALIDO, tipo: "otro" });
  ok(!v.ok && !!v.errores.tipo, "tipo desconocido: error");
  v = validarProducto({ ...VALIDO, idioma: "Klingon" });
  ok(!v.ok && !!v.errores.idioma, "idioma desconocido: error");
  for (const precio of ["0", "-5", "1e5", "12.345", "", "99999999999"]) {
    v = validarProducto({ ...VALIDO, precio });
    ok(!v.ok && !!v.errores.precio, `precio "${precio}": error`);
  }
  for (const cantidad of ["-1", "1.5", "abc", "", "1000001"]) {
    v = validarProducto({ ...VALIDO, cantidad });
    ok(!v.ok && !!v.errores.cantidad, `piezas "${cantidad}": error`);
  }
  for (const slug of ["Con Mayus", "con espacio", "a--b", "-a", "ñandú", "a/b"]) {
    v = validarProducto({ ...VALIDO, slug });
    ok(!v.ok && !!v.errores.slug, `slug "${slug}": error`);
  }
  v = validarProducto({ ...VALIDO, fotos: "https://evil.com/x.jpg" });
  ok(v.ok && !("fotos" in v.datos), "el formulario principal ignora un campo fotos (se manejan aparte)");
  v = validarProducto({ ...VALIDO, nombre: "x".repeat(121) });
  ok(!v.ok && !!v.errores.nombre, "nombre de 121 caracteres: error");
  v = validarProducto({ ...VALIDO, descripcion: "<script>alert(1)</script>" });
  ok(v.ok && v.datos.descripcion === "<script>alert(1)</script>", "descripción con HTML se guarda como texto (React la escapa al mostrarla)");
  v = validarProducto({ ...VALIDO, nombre: "a\u0000b\u0007c" });
  ok(v.ok && v.datos.nombre === "abc", "caracteres de control se quitan");
  v = validarProducto({ ...VALIDO, publicado: "si" });
  ok(v.ok && v.datos.activa === true, "publicado marcado: activa = true");
  ok(slugDesdeNombre("Pokémon ÉLITE #151!!") === "pokemon-elite-151", "slug desde nombre sin acentos ni símbolos");
  v = validarProducto({ ...VALIDO, precio: "12,50" });
  ok(!v.ok && !!v.errores.precio, "precio \"12,50\" (coma decimal): error, no 1250 pesos");
  v = validarProducto({ ...VALIDO, precio: "$12,345.50" });
  ok(v.ok && v.datos.precio_centavos === 1234550, "precio \"$12,345.50\": 1234550 centavos");
  v = validarProducto({ ...VALIDO, nombre: "★★★", slug: "" });
  ok(!v.ok && /No se pudo armar el slug/.test(v.errores.slug ?? ""), "nombre sin letras y slug vacío: pide escribir el slug");

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
