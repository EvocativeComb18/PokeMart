// Pruebas locales del límite por IP (datos falsos, sin red ni base).
// Uso: node pruebas/correr.cjs pruebas/limite/prueba-limite-ip.ts

import { claveIp, limitar, LIMITES, mensajeLimite, normalizarIp, reiniciarAvisosLimite, type DependenciasLimite } from "@/lib/limite-ip";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

function deps(o: Partial<DependenciasLimite> & { respuesta?: { permitido: boolean; reintentarEn: number }; lanza?: boolean } = {}) {
  const claves: string[] = [];
  const d: DependenciasLimite = {
    ip: async () => "201.141.10.20",
    secreto: () => "secreto-de-prueba",
    produccion: () => false,
    consultar: async (clave) => {
      claves.push(clave);
      if (o.lanza) throw Object.assign(new Error("x"), { code: "PGRST202" });
      return o.respuesta ?? { permitido: true, reintentarEn: 0 };
    },
    ...o,
  };
  return { d, claves };
}

async function main() {
  const silencio = () => {
    const e = console.error, i = console.info, w = console.warn;
    console.error = () => {}; console.info = () => {}; console.warn = () => {};
    return () => { console.error = e; console.info = i; console.warn = w; };
  };

  ok(normalizarIp("2806:2f0:9020:1234:abcd:1:2:3") === "2806:2f0:9020:1234::/64", "IPv6: se usa el bloque /64");
  ok(normalizarIp("2806:2f0:9020:1234::1") === normalizarIp("2806:2f0:9020:1234:ffff::9"), "IPv6: dos direcciones del mismo /64 dan la misma clave");
  ok(normalizarIp("::ffff:201.141.10.20") === "201.141.10.20" && normalizarIp(" 201.141.10.20 ") === "201.141.10.20", "IPv4 (también dentro de IPv6) se usa tal cual");
  const k = claveIp("201.141.10.20", "s");
  ok(/^[0-9a-f]{64}$/.test(k) && !k.includes("201") && k !== claveIp("201.141.10.21", "s") && k !== claveIp("201.141.10.20", "otro"),
    "la clave es un HMAC de 64 hex: no contiene la IP y cambia con la IP o el secreto");

  let x = deps();
  let r = await limitar("cotizar", x.d);
  ok(r.permitido && x.claves.length === 1 && !x.claves[0].includes("201.141"), "permitido: a la base solo va el HMAC, nunca la IP");

  let res = silencio();
  x = deps({ respuesta: { permitido: false, reintentarEn: 420 } });
  r = await limitar("crear_pedido", x.d);
  res();
  ok(!r.permitido && r.motivo === "limite" && r.reintentarEn === 420 && mensajeLimite(r) === "Demasiados intentos, espera unos 7 minutos y vuelve a intentar.",
    "límite superado: rechazado con mensaje claro en español y minutos");
  ok(mensajeLimite({ permitido: false, reintentarEn: 30, motivo: "limite" }) === "Demasiados intentos, espera un momento y vuelve a intentar.", "menos de un minuto: \"espera un momento\"");

  // Fallos
  res = silencio();
  x = deps({ lanza: true });
  r = await limitar("crear_pedido", x.d);
  ok(r.permitido, "desarrollo, la función no existe (0010 sin aplicar): falla ABIERTO");
  x = deps({ lanza: true, produccion: () => true });
  r = await limitar("crear_pedido", x.d);
  ok(!r.permitido && r.motivo === "error", "producción, falla la base: el checkout (crear_pedido) falla CERRADO");
  x = deps({ lanza: true, produccion: () => true });
  r = await limitar("cotizar", x.d);
  ok(r.permitido, "producción, falla la base: cotizar falla abierto (no aparta stock)");
  x = deps({ secreto: () => undefined, produccion: () => true });
  r = await limitar("crear_pedido", x.d);
  ok(!r.permitido && x.claves.length === 0, "producción sin LIMITE_IP_SECRETO: checkout cerrado y no consulta");
  x = deps({ secreto: () => undefined });
  r = await limitar("crear_pedido", x.d);
  ok(r.permitido && x.claves.length === 1, "desarrollo sin LIMITE_IP_SECRETO: usa el secreto de desarrollo");
  x = deps({ ip: async () => { throw new Error("sin cabeceras"); } });
  r = await limitar("cotizar", x.d);
  ok(r.permitido && x.claves.length === 1, "sin IP: usa un contador común, no falla");

  // Registros sin IP
  const logs: string[] = []; const ce = console.error, ci = console.info;
  console.error = (...a) => logs.push(a.join(" ")); console.info = (...a) => logs.push(a.join(" "));
  await limitar("crear_pedido", deps({ respuesta: { permitido: false, reintentarEn: 60 } }).d);
  await limitar("crear_pedido", deps({ lanza: true, produccion: () => true }).d);
  console.error = ce; console.info = ci;
  res();
  ok(logs.length === 2 && !logs.join().includes("201.141") && !logs.join().includes(claveIp("201.141.10.20", "secreto-de-prueba")),
    "registros sin IP ni HMAC completo (solo 8 caracteres)");

  ok(LIMITES.crear_pedido.cerradoEnProduccion && !LIMITES.cotizar.cerradoEnProduccion
     && LIMITES.crear_pedido.maximo < LIMITES.cotizar.maximo, "límites distintos por cubeta; solo crear_pedido cierra en producción");

  ok(LIMITES.login.cerradoEnProduccion && LIMITES.login.maximo === 10 && LIMITES.login.ventanaSegundos === 900,
    "login: 10 intentos cada 15 min por IP y falla cerrado en producción");
  ok(!LIMITES.completar.cerradoEnProduccion && LIMITES.completar.maximo === 10, "Completar pago: 10 por minuto por IP");
  res = silencio();
  x = deps({ lanza: true, produccion: () => true });
  r = await limitar("login", x.d);
  res();
  ok(!r.permitido, "producción, falla la base: el login falla CERRADO");

  // Falla abierto: aviso (console.warn, no console.error), una vez por cubeta.
  reiniciarAvisosLimite();
  const avisos: string[] = []; const errores: string[] = [];
  const cw = console.warn, ce2 = console.error;
  console.warn = (...a) => avisos.push(a.join(" ")); console.error = (...a) => errores.push(a.join(" "));
  await limitar("cotizar", deps({ lanza: true }).d);
  await limitar("cotizar", deps({ lanza: true }).d);
  await limitar("cotizar", deps({ secreto: () => undefined, lanza: true }).d);
  await limitar("resultado", deps({ lanza: true }).d);
  console.warn = cw; console.error = ce2;
  ok(avisos.length === 2 && errores.length === 0
     && avisos[0] === "[limite_ip/abierto] codigo=PGRST202 cubeta=cotizar"
     && avisos[1].includes("cubeta=resultado"),
    "falla abierto: aviso (warn, no error), una sola vez por cubeta");

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
