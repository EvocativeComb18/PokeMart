// Pruebas locales de la verificación en dos pasos (MFA) con datos FALSOS:
// - decidirMfa y comprobarAdmin con sesiones aal1/aal2, con y sin dispositivo,
//   dentro y fuera de producción (is_admin solo se pregunta después del MFA).
// - verificarCodigoCon, iniciarRegistroCon y confirmarRegistroCon.
// - exigirFactorMfa, robots y proxy (/cuenta pide sesión).
// Uso: node pruebas/correr.cjs pruebas/admin/prueba-mfa.ts

import { readFileSync } from "node:fs";
import { comprobarAdmin, exigirFactorMfa, tieneDispositivo, type ClienteAuth } from "@/lib/admin/guard";
import {
  MAX_DISPOSITIVOS,
  MENSAJES_MFA,
  confirmarRegistroCon,
  decidirMfa,
  iniciarRegistroCon,
  limpiarCodigo,
  verificarCodigoCon,
  type DependenciasMfa,
  type NivelAal,
} from "@/lib/admin/mfa";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

const ADMIN = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "admin@example.com" };
const F1 = "11111111-1111-4111-8111-111111111111";
const F2 = "22222222-2222-4222-8222-222222222222";
const NUEVO = "33333333-3333-4333-8333-333333333333";
const SIN_FACTOR: NivelAal = { currentLevel: "aal1", nextLevel: "aal1" };
const FALTA_CODIGO: NivelAal = { currentLevel: "aal1", nextLevel: "aal2" };
const VERIFICADO: NivelAal = { currentLevel: "aal2", nextLevel: "aal2" };

// nivel: lo que dice la cookie/token. factores: lo que devuelve getUser() del servidor.
function cliente(o: { nivel?: NivelAal | null; factores?: { status: string }[]; errorNivel?: boolean; lanzaNivel?: boolean; esAdmin?: unknown; errorRpc?: boolean }) {
  const c = {
    rpcLlamado: 0,
    auth: {
      getUser: async () => ({ data: { user: { ...ADMIN, factors: o.factores ?? [] } }, error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => {
          if (o.lanzaNivel) throw new Error("red");
          return { data: o.nivel ?? null, error: o.errorNivel ? { message: "x" } : null };
        },
      },
    },
    rpc: async () => {
      c.rpcLlamado++;
      return { data: o.esAdmin ?? true, error: o.errorRpc ? { code: "42501" } : null };
    },
  };
  return c as ClienteAuth & { rpcLlamado: number };
}
const CON = [{ status: "verified" }];
const SOLO_SIN_VERIFICAR = [{ status: "unverified" }];

function form(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

function deps(o: Partial<{
  sesion: boolean;
  nivel: NivelAal | null;
  verificados: string[] | null;
  sinVerificar: string[] | null;
  codigoBueno: { factor: string; codigo: string } | null;
  registro: { id: string; qr: string; secreto: string } | null;
  limite: string | null;
}> = {}) {
  const registro = {
    verificar: [] as string[],
    registrar: [] as string[],
    quitar: [] as string[],
  };
  const d: DependenciasMfa = {
    haySesion: async () => o.sesion ?? true,
    nivel: async () => (o.nivel === undefined ? VERIFICADO : o.nivel),
    factoresVerificados: async () => {
      if (o.verificados === null) throw new Error("red");
      return (o.verificados ?? [F1]).map((id) => ({ id }));
    },
    factoresSinVerificar: async () => {
      if (o.sinVerificar === null) throw new Error("red");
      return (o.sinVerificar ?? []).map((id) => ({ id }));
    },
    verificar: async (factor, codigo) => {
      registro.verificar.push(`${factor}:${codigo}`);
      const bueno = o.codigoBueno === undefined ? { factor: F1, codigo: "123456" } : o.codigoBueno;
      return !!bueno && bueno.factor === factor && bueno.codigo === codigo;
    },
    registrar: async (nombre) => {
      registro.registrar.push(nombre);
      return o.registro === undefined ? { id: NUEVO, qr: "data:image/svg+xml;utf-8,<svg/>", secreto: "ABCDEF" } : o.registro;
    },
    quitar: async (id) => {
      registro.quitar.push(id);
    },
    limitar: async () => o.limite ?? null,
    ahora: () => new Date("2026-12-18T10:30:00Z"),
  };
  return { d, registro };
}

async function main() {
  // ── decidirMfa ─────────────────────────────────────────────────────────
  ok(decidirMfa(VERIFICADO, true) === "ok", "aal2: ok (también en producción)");
  ok(decidirMfa(FALTA_CODIGO, false) === "requiere_codigo", "con dispositivo y sesión aal1 fuera de producción: requiere_codigo");
  ok(decidirMfa(FALTA_CODIGO, true) === "requiere_codigo", "con dispositivo y sesión aal1 en producción: requiere_codigo");
  ok(decidirMfa(SIN_FACTOR, true) === "requiere_registro", "sin dispositivo en producción: requiere_registro");
  ok(decidirMfa(SIN_FACTOR, false) === "ok", "sin dispositivo fuera de producción: ok");
  ok(decidirMfa({ currentLevel: "aal1", nextLevel: null }, true) === "requiere_registro", "nextLevel null en producción: requiere_registro");
  ok(decidirMfa(null, false) === "error", "nivel ilegible: error");
  ok(decidirMfa({ currentLevel: null, nextLevel: null }, false) === "error", "nivel vacío: error");
  ok(decidirMfa({ currentLevel: "aal3", nextLevel: "aal3" }, false) === "error", "nivel desconocido: error");

  // ── comprobarAdmin con MFA ─────────────────────────────────────────────
  const EXIGIR = { exigirFactor: true };
  const NO_EXIGIR = { exigirFactor: false };
  let c = cliente({ nivel: FALTA_CODIGO, factores: CON });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "requiere_codigo" && c.rpcLlamado === 0, "admin aal1 con dispositivo: requiere_codigo (sin preguntar is_admin)");
  c = cliente({ nivel: SIN_FACTOR, factores: CON });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "requiere_codigo", "cookie editada sin factores pero el servidor dice que hay: requiere_codigo");
  c = cliente({ nivel: FALTA_CODIGO, factores: [] });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "admin", "cookie vieja con factor pero el servidor dice que no hay (desarrollo): admin");
  c = cliente({ nivel: SIN_FACTOR, factores: SOLO_SIN_VERIFICAR });
  ok((await comprobarAdmin(c, EXIGIR)).estado === "requiere_registro", "solo un factor sin verificar en producción: requiere_registro");
  c = cliente({ nivel: SIN_FACTOR });
  ok((await comprobarAdmin(c, EXIGIR)).estado === "requiere_registro" && c.rpcLlamado === 0, "producción sin dispositivo: requiere_registro (sin preguntar is_admin)");
  c = cliente({ nivel: SIN_FACTOR });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "admin", "desarrollo sin dispositivo: admin");
  c = cliente({ nivel: SIN_FACTOR, esAdmin: false });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "requiere_registro", "desarrollo con la 0015 (is_admin false en aal1) y sin dispositivo: requiere_registro, no 404");
  c = cliente({ nivel: SIN_FACTOR, esAdmin: true, errorRpc: true });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "no_admin", "is_admin con error: no_admin");
  c = cliente({ nivel: VERIFICADO, factores: CON });
  ok((await comprobarAdmin(c, EXIGIR)).estado === "admin" && c.rpcLlamado === 1, "producción aal2: admin");
  c = cliente({ nivel: VERIFICADO, factores: CON, esAdmin: false });
  ok((await comprobarAdmin(c, EXIGIR)).estado === "no_admin", "aal2 sin rol admin: no_admin");
  c = cliente({ nivel: VERIFICADO, errorNivel: true });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "no_admin" && c.rpcLlamado === 0, "error al leer el nivel: no_admin (falla cerrado)");
  c = cliente({ lanzaNivel: true });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "no_admin", "lectura del nivel lanza: no_admin");
  c = cliente({ nivel: null });
  ok((await comprobarAdmin(c, NO_EXIGIR)).estado === "no_admin", "sin datos de nivel: no_admin");
  ok(tieneDispositivo({ id: "x", factors: CON }) && !tieneDispositivo({ id: "x", factors: null }) && !tieneDispositivo({ id: "x" }), "tieneDispositivo: solo con un factor verificado");

  // ── exigirFactorMfa ────────────────────────────────────────────────────
  ok(exigirFactorMfa({ VERCEL_ENV: "production" }), "VERCEL_ENV=production: se exige");
  ok(exigirFactorMfa({ VERCEL_ENV: "preview" }), "vista previa de Vercel (pública): se exige");
  ok(!exigirFactorMfa({ VERCEL_ENV: "development" }), "VERCEL_ENV=development: no se exige");
  ok(!exigirFactorMfa({}), "local: no se exige");
  ok(exigirFactorMfa({ ADMIN_EXIGIR_MFA: "1" }), "ADMIN_EXIGIR_MFA=1: se exige");
  ok(!exigirFactorMfa({ ADMIN_EXIGIR_MFA: "true" }), "ADMIN_EXIGIR_MFA=true (no es 1): no se exige");

  // ── limpiarCodigo ──────────────────────────────────────────────────────
  ok(limpiarCodigo("123456") === "123456", "código de 6 dígitos");
  ok(limpiarCodigo(" 123 456 ") === "123456", "código con espacios");
  for (const malo of ["12345", "1234567", "12a456", "", null, 123456]) {
    ok(limpiarCodigo(malo) === null, `código inválido ${JSON.stringify(malo)}: null`);
  }

  // ── verificarCodigoCon ─────────────────────────────────────────────────
  let x = deps();
  ok((await verificarCodigoCon(x.d, form({ codigo: "123456" }))).ok, "código correcto: ok");
  x = deps();
  let r = await verificarCodigoCon(x.d, form({ codigo: "654321" }));
  ok(!r.ok && r.error === MENSAJES_MFA.codigo_incorrecto, "código incorrecto: mensaje fijo");
  x = deps({ verificados: [F1, F2], codigoBueno: { factor: F2, codigo: "111222" } });
  ok((await verificarCodigoCon(x.d, form({ codigo: "111 222" }))).ok && x.registro.verificar.length === 2, "con 2 dispositivos: sirve el código del segundo");
  x = deps();
  r = await verificarCodigoCon(x.d, form({ codigo: "12" }));
  ok(!r.ok && r.error === MENSAJES_MFA.codigo_formato && x.registro.verificar.length === 0, "formato malo: no se llama a Supabase");
  x = deps({ limite: "Demasiados intentos" });
  r = await verificarCodigoCon(x.d, form({ codigo: "123456" }));
  ok(!r.ok && r.error === "Demasiados intentos" && x.registro.verificar.length === 0, "límite por IP: no se verifica");
  x = deps({ sesion: false });
  r = await verificarCodigoCon(x.d, form({ codigo: "123456" }));
  ok(!r.ok && r.error === MENSAJES_MFA.sin_sesion, "sin sesión: mensaje de sesión");
  x = deps({ verificados: [] });
  r = await verificarCodigoCon(x.d, form({ codigo: "123456" }));
  ok(!r.ok && r.error === MENSAJES_MFA.sin_factor, "sin dispositivo: pide activarlo");
  x = deps({ verificados: null });
  r = await verificarCodigoCon(x.d, form({ codigo: "123456" }));
  ok(!r.ok && r.error === MENSAJES_MFA.error, "error al leer dispositivos: mensaje genérico");

  // ── iniciarRegistroCon ─────────────────────────────────────────────────
  x = deps({ verificados: [], nivel: SIN_FACTOR, sinVerificar: [F2] });
  let ini = await iniciarRegistroCon(x.d);
  ok(ini.ok && ini.factorId === NUEVO && ini.secreto === "ABCDEF", "primer dispositivo con sesión aal1: devuelve QR y clave");
  ok(x.registro.quitar.join() === F2, "quita antes el intento abandonado (sin verificar)");
  ok(x.registro.registrar[0] === "Dispositivo 1 (2026-12-18 10:30 UTC)", "nombre del dispositivo con fecha");
  x = deps({ verificados: [F1], nivel: FALTA_CODIGO });
  ini = await iniciarRegistroCon(x.d);
  ok(!ini.ok && ini.error === MENSAJES_MFA.primero_codigo && x.registro.registrar.length === 0, "segundo dispositivo con sesión aal1: primero el código");
  x = deps({ verificados: [F1], nivel: VERIFICADO });
  ini = await iniciarRegistroCon(x.d);
  ok(ini.ok && x.registro.registrar[0].startsWith("Dispositivo 2"), "segundo dispositivo con sesión aal2: ok");
  x = deps({ verificados: [F1, F2], nivel: VERIFICADO });
  ini = await iniciarRegistroCon(x.d);
  ok(!ini.ok && ini.error === MENSAJES_MFA.maximo && x.registro.registrar.length === 0, `máximo ${MAX_DISPOSITIVOS} dispositivos`);
  x = deps({ verificados: [], nivel: SIN_FACTOR, registro: null });
  ini = await iniciarRegistroCon(x.d);
  ok(!ini.ok && ini.error === MENSAJES_MFA.error, "Supabase no registra: mensaje genérico");
  x = deps({ verificados: [], nivel: SIN_FACTOR, registro: { id: "no-es-uuid", qr: "q", secreto: "s" } });
  ini = await iniciarRegistroCon(x.d);
  ok(!ini.ok, "id de factor que no es uuid: error");
  x = deps({ verificados: [], nivel: null });
  ini = await iniciarRegistroCon(x.d);
  ok(!ini.ok && ini.error === MENSAJES_MFA.error, "nivel ilegible: error");
  x = deps({ sesion: false });
  ini = await iniciarRegistroCon(x.d);
  ok(!ini.ok && ini.error === MENSAJES_MFA.sin_sesion && x.registro.registrar.length === 0, "sin sesión: no registra");
  x = deps({ limite: "Demasiados intentos", verificados: [], nivel: SIN_FACTOR });
  ini = await iniciarRegistroCon(x.d);
  ok(!ini.ok && x.registro.registrar.length === 0, "límite por IP: no registra");

  // ── confirmarRegistroCon ───────────────────────────────────────────────
  x = deps({ sinVerificar: [NUEVO], codigoBueno: { factor: NUEVO, codigo: "999000" } });
  ok((await confirmarRegistroCon(x.d, form({ factor: NUEVO.toUpperCase(), codigo: "999000" }))).ok, "confirmar con el primer código: ok");
  x = deps({ sinVerificar: [NUEVO], codigoBueno: { factor: NUEVO, codigo: "999000" } });
  r = await confirmarRegistroCon(x.d, form({ factor: NUEVO, codigo: "000999" }));
  ok(!r.ok && r.error === MENSAJES_MFA.codigo_incorrecto, "confirmar con código incorrecto: error");
  x = deps({ sinVerificar: [NUEVO] });
  r = await confirmarRegistroCon(x.d, form({ factor: F1, codigo: "123456" }));
  ok(!r.ok && r.error === MENSAJES_MFA.datos && x.registro.verificar.length === 0, "factor que no está pendiente en esta cuenta: no se verifica");
  x = deps({ sinVerificar: [NUEVO] });
  r = await confirmarRegistroCon(x.d, form({ factor: "x", codigo: "123456" }));
  ok(!r.ok && r.error === MENSAJES_MFA.datos, "factor inválido: error de datos");
  x = deps({ sinVerificar: null });
  r = await confirmarRegistroCon(x.d, form({ factor: NUEVO, codigo: "123456" }));
  ok(!r.ok && r.error === MENSAJES_MFA.error, "no se pueden leer los pendientes: error");

  // ── Mensajes sin datos internos ────────────────────────────────────────
  ok(Object.values(MENSAJES_MFA).every((m) => !/supabase|aal|factor|totp/i.test(m) || m.includes("Supabase")), "mensajes sin términos técnicos (salvo pedir ayuda en Supabase)");

  // ── Proxy y robots ─────────────────────────────────────────────────────
  const proxy = readFileSync("src/proxy.ts", "utf8");
  ok(/pathname === "\/cuenta" \|\| pathname\.startsWith\("\/cuenta\/"\)/.test(proxy), "proxy: /cuenta sin sesión va a /login");
  ok(readFileSync("src/app/robots.ts", "utf8").includes('"/cuenta"'), "robots: /cuenta no se indexa");
  const auth = readFileSync("src/lib/auth.ts", "utf8");
  ok(auth.includes('redirect("/cuenta/codigo")') && auth.includes('redirect("/cuenta/seguridad")'), "requireAdmin manda a /cuenta/codigo y /cuenta/seguridad");
  ok(!readFileSync("src/app/login/actions.ts", "utf8").includes("getAuthenticatorAssuranceLevel"), "login: decide con los factores del servidor, no con el nivel de la cookie");
  ok(!readFileSync("src/app/cuenta/codigo/page.tsx", "utf8").includes("nivelSiguiente"), "página del código: usa los dispositivos del servidor");

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
