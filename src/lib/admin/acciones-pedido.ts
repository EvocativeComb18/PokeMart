// Acciones del panel sobre pedidos. Núcleo sin Next ni "server-only" para
// probarlo con dependencias falsas; las Server Actions
// (src/app/admin/pedidos/acciones.ts) lo llaman con las reales.
//
// Orden en cada acción:
// 1. verificarAdmin() ANTES de leer el formulario.
// 2. Validar en el servidor con los MISMOS formatos que la base (0008).
// 3. Llamar la función de la base (admin_*), que vuelve a revisar
//    is_admin(), bloquea el pedido y deja el evento.
// 4. "enviado": programar el correo de envío (after(); no bloquea).
// Mensajes fijos. Nada de lo escrito se registra.

import { esUuid } from "@/lib/carrito/reglas";
import type { Admin } from "./guard";

// Iguales a los CHECK y validaciones de 0008_admin_pedidos_fotos.sql.
export const PAQUETERIA = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9][A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 .&-]{1,59}$/;
export const GUIA = /^[A-Za-z0-9][A-Za-z0-9 -]{2,59}$/;

export type FuncionPedido =
  | "admin_marcar_enviado"
  | "admin_corregir_guia"
  | "admin_resolver_revision"
  | "admin_cancelar_pedido_pagado";

export type DependenciasPedido = {
  verificarAdmin: () => Promise<Admin | null>;
  llamar: (funcion: FuncionPedido, args: Record<string, string>, conocidas: readonly string[]) => Promise<string>;
  programarCorreoEnvio: (pedidoId: string) => void;
};

export type ResultadoAccion = { ok: true; aviso: string } | { ok: false; error: string };

const NO_AUTORIZADO: ResultadoAccion = { ok: false, error: "No autorizado." };
const ERROR: ResultadoAccion = { ok: false, error: "No pudimos hacerlo. Intenta de nuevo en un momento." };

function texto(formData: FormData, campo: string, max: number): string {
  const v = formData.get(campo);
  return typeof v === "string" ? v.trim().slice(0, max + 1) : "";
}

function idPedido(formData: FormData): string | null {
  const v = formData.get("pedido");
  return typeof v === "string" && esUuid(v.toLowerCase()) ? v.toLowerCase() : null;
}

const RESPUESTAS_ENVIO = ["enviado", "ya_enviado", "no_pagado", "en_revision", "pago_no_aprobado", "no_existe"] as const;
const MENSAJES_ENVIO: Record<string, ResultadoAccion> = {
  enviado: { ok: true, aviso: "enviado" },
  ya_enviado: { ok: false, error: "Este pedido ya estaba marcado como enviado." },
  no_pagado: { ok: false, error: "Solo se pueden enviar pedidos pagados." },
  en_revision: { ok: false, error: "Este pedido está en revisión: resuélvelo antes de enviarlo." },
  pago_no_aprobado: {
    ok: false,
    error: "El pago de este pedido ya no está aprobado (reembolso o contracargo). No se puede enviar.",
  },
  no_existe: { ok: false, error: "Ese pedido no existe." },
  datos_invalidos: { ok: false, error: "Revisa la paquetería y la guía." },
  no_autorizado: NO_AUTORIZADO,
};

export async function marcarEnviadoCon(deps: DependenciasPedido, formData: FormData): Promise<ResultadoAccion> {
  if (!(await deps.verificarAdmin().catch(() => null))) return NO_AUTORIZADO;
  const pedido = idPedido(formData);
  const paqueteria = texto(formData, "paqueteria", 60);
  const guia = texto(formData, "guia", 60);
  if (!pedido) return ERROR;
  if (formData.get("confirmo") !== "si") {
    return { ok: false, error: "Marca la casilla para confirmar que el pedido ya salió." };
  }
  if (!PAQUETERIA.test(paqueteria) || !GUIA.test(guia)) return MENSAJES_ENVIO.datos_invalidos;

  const r = await deps
    .llamar("admin_marcar_enviado", { p_pedido: pedido, p_paqueteria: paqueteria, p_guia: guia }, RESPUESTAS_ENVIO)
    .catch(() => "error");
  if (r === "enviado") {
    try {
      deps.programarCorreoEnvio(pedido);
    } catch {
      // El correo nunca hace fallar la acción.
    }
  }
  return MENSAJES_ENVIO[r] ?? ERROR;
}

const RESPUESTAS_GUIA = ["corregida", "sin_cambios", "no_enviado", "no_existe"] as const;
const MENSAJES_GUIA: Record<string, ResultadoAccion> = {
  corregida: { ok: true, aviso: "guia_corregida" },
  sin_cambios: { ok: false, error: "La paquetería y la guía ya eran esas." },
  no_enviado: { ok: false, error: "Solo se corrige la guía de pedidos enviados." },
  no_existe: { ok: false, error: "Ese pedido no existe." },
  datos_invalidos: { ok: false, error: "Revisa la paquetería y la guía." },
  no_autorizado: NO_AUTORIZADO,
};

export async function corregirGuiaCon(deps: DependenciasPedido, formData: FormData): Promise<ResultadoAccion> {
  if (!(await deps.verificarAdmin().catch(() => null))) return NO_AUTORIZADO;
  const pedido = idPedido(formData);
  const paqueteria = texto(formData, "paqueteria", 60);
  const guia = texto(formData, "guia", 60);
  if (!pedido) return ERROR;
  if (!PAQUETERIA.test(paqueteria) || !GUIA.test(guia)) return MENSAJES_GUIA.datos_invalidos;
  const r = await deps
    .llamar("admin_corregir_guia", { p_pedido: pedido, p_paqueteria: paqueteria, p_guia: guia }, RESPUESTAS_GUIA)
    .catch(() => "error");
  // No se manda otro correo al corregir (evita correos repetidos).
  return MENSAJES_GUIA[r] ?? ERROR;
}

const RESPUESTAS_REVISION = ["resuelto", "sin_revision", "no_existe"] as const;
const MENSAJES_REVISION: Record<string, ResultadoAccion> = {
  resuelto: { ok: true, aviso: "revision_resuelta" },
  sin_revision: { ok: false, error: "Este pedido ya no estaba en revisión." },
  no_existe: { ok: false, error: "Ese pedido no existe." },
  datos_invalidos: { ok: false, error: "Escribe una nota de 3 a 300 caracteres." },
  no_autorizado: NO_AUTORIZADO,
};

export async function resolverRevisionCon(deps: DependenciasPedido, formData: FormData): Promise<ResultadoAccion> {
  if (!(await deps.verificarAdmin().catch(() => null))) return NO_AUTORIZADO;
  const pedido = idPedido(formData);
  const nota = texto(formData, "nota", 300);
  if (!pedido) return ERROR;
  if (nota.length < 3 || nota.length > 300) return MENSAJES_REVISION.datos_invalidos;
  const r = await deps
    .llamar("admin_resolver_revision", { p_pedido: pedido, p_nota: nota }, RESPUESTAS_REVISION)
    .catch(() => "error");
  if (r === "resuelto") {
    // Si el pedido ya estaba enviado y su correo de envío no salió (por la
    // revisión), se intenta ahora. reclamar_correo_envio decide (solo
    // enviados, sin revisión, una sola vez); si no aplica, no hace nada.
    try {
      deps.programarCorreoEnvio(pedido);
    } catch {
      // El correo nunca hace fallar la acción.
    }
  }
  return MENSAJES_REVISION[r] ?? ERROR;
}

// Reenviar el correo de envío (por ejemplo, si Resend falló). No cambia el
// pedido: solo lo programa; reclamar_correo_envio decide si aplica (pedido
// enviado, sin revisión y con el correo aún sin enviar).
export async function reenviarCorreoEnvioCon(deps: DependenciasPedido, formData: FormData): Promise<ResultadoAccion> {
  if (!(await deps.verificarAdmin().catch(() => null))) return NO_AUTORIZADO;
  const pedido = idPedido(formData);
  if (!pedido) return ERROR;
  try {
    deps.programarCorreoEnvio(pedido);
  } catch {
    return ERROR;
  }
  return { ok: true, aviso: "correo_programado" };
}

// Cancelar un pedido YA PAGADO (0009): devuelve el stock. NO devuelve el
// dinero: el reembolso se hace en el panel de Mercado Pago. Exige la casilla
// de confirmación y un motivo (que no va a los eventos ni a los registros).
const RESPUESTAS_CANCELAR = ["cancelado", "ya_cancelado", "ya_enviado", "no_pagado", "no_existe"] as const;
const MENSAJES_CANCELAR: Record<string, ResultadoAccion> = {
  cancelado: { ok: true, aviso: "cancelado" },
  ya_cancelado: { ok: false, error: "Este pedido ya estaba cancelado." },
  ya_enviado: { ok: false, error: "Este pedido ya se envió: no se puede cancelar desde el panel." },
  no_pagado: { ok: false, error: "Solo se cancelan aquí pedidos pagados (los sin pagar vencen solos)." },
  no_existe: { ok: false, error: "Ese pedido no existe." },
  datos_invalidos: { ok: false, error: "Escribe el motivo (3 a 300 caracteres)." },
  no_autorizado: NO_AUTORIZADO,
};

export async function cancelarPagadoCon(deps: DependenciasPedido, formData: FormData): Promise<ResultadoAccion> {
  if (!(await deps.verificarAdmin().catch(() => null))) return NO_AUTORIZADO;
  const pedido = idPedido(formData);
  const motivo = texto(formData, "motivo", 300);
  if (!pedido) return ERROR;
  if (formData.get("confirmo") !== "si") {
    return { ok: false, error: "Marca la casilla: confirma que harás el reembolso en Mercado Pago." };
  }
  if (motivo.length < 3 || motivo.length > 300) return MENSAJES_CANCELAR.datos_invalidos;
  const r = await deps
    .llamar("admin_cancelar_pedido_pagado", { p_pedido: pedido, p_motivo: motivo }, RESPUESTAS_CANCELAR)
    .catch(() => "error");
  return MENSAJES_CANCELAR[r] ?? ERROR;
}
