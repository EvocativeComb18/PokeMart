import "server-only";

// Registro de errores en el servidor SIN datos personales.
//
// Nunca se registra el objeto de error completo de Supabase/Postgres: su
// message, details o hint pueden incluir la fila completa (nombre, correo,
// dirección...). Solo se registra:
// - el contexto (qué operación falló),
// - el código de error (por ejemplo "23514" o "P0001") si lo hay,
// - y datos propios que no son personales (id del pedido, id del pago).

type Extra = Record<string, string | number | null | undefined>;

export function codigoDeError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const codigo = (error as { code?: unknown }).code;
    if (typeof codigo === "string" && /^[A-Za-z0-9_]{1,20}$/.test(codigo)) return codigo;
    const nombre = (error as { name?: unknown }).name;
    if (typeof nombre === "string" && /^[A-Za-z]{1,40}$/.test(nombre)) return nombre;
  }
  return "desconocido";
}

export function registrarError(contexto: string, error?: unknown, extra: Extra = {}) {
  const partes = [`[${contexto}]`];
  if (error !== undefined) partes.push(`codigo=${codigoDeError(error)}`);
  for (const [clave, valor] of Object.entries(extra)) {
    if (valor !== undefined && valor !== null) partes.push(`${clave}=${valor}`);
  }
  console.error(partes.join(" "));
}

// Aviso: algo no salió como debía pero la tienda sigue funcionando (por
// ejemplo, el límite por IP falló abierto). console.warn, no console.error:
// en `next dev` un console.error sale como alerta roja en la página.
export function registrarAviso(contexto: string, extra: Extra = {}) {
  const partes = [`[${contexto}]`];
  for (const [clave, valor] of Object.entries(extra)) {
    if (valor !== undefined && valor !== null) partes.push(`${clave}=${valor}`);
  }
  console.warn(partes.join(" "));
}

export function registrarInfo(contexto: string, extra: Extra) {
  const partes = [`[${contexto}]`];
  for (const [clave, valor] of Object.entries(extra)) {
    if (valor !== undefined && valor !== null) partes.push(`${clave}=${valor}`);
  }
  console.info(partes.join(" "));
}
