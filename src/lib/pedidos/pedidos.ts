import "server-only";

// Capa de pedidos: la ÚNICA parte del código que usa la llave secreta de
// Supabase. Llama a las funciones de 0003_pedidos.sql y lee pedidos.
//
// Registro de errores: solo el código del error y ids propios (pedido, pago),
// nunca el objeto de error completo ni datos personales (ver registro.ts).

import type { LineaCarrito } from "@/lib/carrito/reglas";
import { costoEnvioCentavos } from "@/lib/envio";
import { esUrlCheckoutMp } from "@/lib/mercadopago/api";
import { registrarError } from "@/lib/registro";
import { clienteServicio } from "@/lib/supabase/servicio";
import type { Tipo } from "@/types/producto";
import { VIGENCIA_PEDIDO_MINUTOS, type EstadoPedido } from "./reglas";
import type { DatosContacto } from "./validar-checkout";

// ── Liberar vencidos ────────────────────────────────────────────────────
// Se llama aparte (no dentro de crear_pedido) para que cada operación
// bloquee filas en su propia transacción.
export async function liberarPedidosVencidos(): Promise<void> {
  const { error } = await clienteServicio().rpc("liberar_pedidos_vencidos");
  if (error) registrarError("pedidos/liberar_vencidos", error);
}

// ── Crear ───────────────────────────────────────────────────────────────
export type ResultadoCrear =
  | { ok: true; pedidoId: string }
  | { ok: false; motivo: "sin_stock" | "limite_pendientes" | "datos_invalidos" | "error" };

const MOTIVOS_SQL = new Set(["sin_stock", "limite_pendientes", "datos_invalidos"]);

export async function crearPedido(
  lineas: LineaCarrito[],
  contacto: DatosContacto,
): Promise<ResultadoCrear> {
  const { data, error } = await clienteServicio().rpc("crear_pedido", {
    p_items: lineas.map(({ id, cantidad }) => ({ id, cantidad })),
    p_contacto: { ...contacto, acepta_terminos: true },
    p_envio_centavos: costoEnvioCentavos(true),
    p_minutos_vigencia: VIGENCIA_PEDIDO_MINUTOS,
  });

  if (error) {
    // Nuestros errores (P0001) traen como mensaje una palabra clave fija;
    // un CHECK que falla (23514) o un dato nulo (23502) es entrada inválida.
    // El mensaje solo se COMPARA con la lista; nunca se registra.
    if (error.code === "P0001" && MOTIVOS_SQL.has(error.message)) {
      return { ok: false, motivo: error.message as "sin_stock" | "limite_pendientes" | "datos_invalidos" };
    }
    if (error.code === "23514" || error.code === "23502") {
      return { ok: false, motivo: "datos_invalidos" };
    }
    registrarError("pedidos/crear", error);
    return { ok: false, motivo: "error" };
  }
  if (typeof data !== "string") {
    registrarError("pedidos/crear/respuesta_inesperada");
    return { ok: false, motivo: "error" };
  }
  return { ok: true, pedidoId: data };
}

// Guarda el id de la orden de Mercado Pago y su enlace de pago (una sola
// vez, solo si el pedido sigue pendiente). La base vuelve a validar el enlace.
export async function registrarOrden(
  pedidoId: string,
  ordenId: string,
  checkoutUrl: string,
): Promise<boolean> {
  const { data, error } = await clienteServicio().rpc("registrar_orden", {
    p_pedido: pedidoId,
    p_orden_id: ordenId,
    p_checkout_url: checkoutUrl,
  });
  if (error) {
    registrarError("pedidos/registrar_orden", error, { pedido: pedidoId, orden: ordenId });
    return false;
  }
  return data === true;
}

// Cancela un pedido pendiente y devuelve su stock.
// true: se canceló; false: ya no estaba pendiente; null: la base falló.
export async function cancelarPedidoPendiente(pedidoId: string): Promise<boolean | null> {
  const { data, error } = await clienteServicio().rpc("cancelar_pedido_pendiente", {
    p_pedido: pedidoId,
  });
  if (error) {
    registrarError("pedidos/cancelar", error, { pedido: pedidoId });
    return null;
  }
  return data === true;
}

// ── Leer (sin datos personales) ─────────────────────────────────────────
export type ItemPedido = {
  slug: string;
  nombre: string;
  tipo: Tipo;
  cantidad: number;
  precioUnitarioCentavos: number;
  subtotalCentavos: number;
};

// Lo que se puede mostrar en la página de resultado o mandar a Mercado
// Pago. A propósito NO incluye nombre, correo, teléfono ni dirección.
export type PedidoPublico = {
  id: string;
  numero: number;
  estado: EstadoPedido;
  subtotalCentavos: number;
  envioCentavos: number;
  totalCentavos: number;
  venceEn: string;
  // Id de la orden de Mercado Pago creada para el pedido (de la base).
  mpOrdenId: string | null;
  // Último estado del pago visto en Mercado Pago (pending, rejected...).
  mpEstado: string | null;
  // Javi debe revisarlo (monto distinto, pago revertido...). Sin el motivo.
  requiereRevision: boolean;
  // Hubo un cobro que confirmó el pedido (mp_pago_id). Sin el id.
  pagoConfirmado: boolean;
  items: ItemPedido[];
};

type FilaPedido = {
  id: string;
  numero: number;
  estado: EstadoPedido;
  subtotal_centavos: number;
  envio_centavos: number;
  total_centavos: number;
  vence_en: string;
  mp_orden_id: string | null;
  mp_estado: string | null;
  requiere_revision: boolean;
  mp_pago_id: string | null;
  pedido_items: {
    slug: string;
    nombre: string;
    tipo: Tipo;
    cantidad: number;
    precio_unitario_centavos: number;
    subtotal_centavos: number;
  }[];
};

export async function obtenerPedidoPublico(pedidoId: string): Promise<PedidoPublico | null> {
  const { data, error } = await clienteServicio()
    .from("pedidos")
    .select(
      "id, numero, estado, subtotal_centavos, envio_centavos, total_centavos, vence_en, mp_orden_id, mp_estado, requiere_revision, mp_pago_id, pedido_items (slug, nombre, tipo, cantidad, precio_unitario_centavos, subtotal_centavos)",
    )
    .eq("id", pedidoId)
    .returns<FilaPedido[]>()
    .maybeSingle();

  if (error) {
    registrarError("pedidos/obtener", error, { pedido: pedidoId });
    throw new Error("No se pudo leer el pedido.");
  }
  if (!data) return null;

  return {
    id: data.id,
    numero: data.numero,
    estado: data.estado,
    subtotalCentavos: data.subtotal_centavos,
    envioCentavos: data.envio_centavos,
    totalCentavos: data.total_centavos,
    venceEn: data.vence_en,
    mpOrdenId: data.mp_orden_id,
    mpEstado: data.mp_estado,
    requiereRevision: data.requiere_revision === true,
    pagoConfirmado: data.mp_pago_id !== null,
    items: [...data.pedido_items]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es-MX"))
      .map((i) => ({
        slug: i.slug,
        nombre: i.nombre,
        tipo: i.tipo,
        cantidad: i.cantidad,
        precioUnitarioCentavos: i.precio_unitario_centavos,
        subtotalCentavos: i.subtotal_centavos,
      })),
  };
}

// ── Confirmar pago ──────────────────────────────────────────────────────
export const RESULTADOS_PAGO = [
  "pedido_no_existe",
  "orden_distinta",
  "ya_pagado",
  "pago_revertido",
  "no_aprobado",
  "monto_distinto",
  "pago_duplicado",
  "pagado",
  "pagado_tras_vencer",
  "pagado_sin_stock",
] as const;
export type ResultadoPago = (typeof RESULTADOS_PAGO)[number];

// Aplica a un pedido un cobro (orden) YA CONSULTADO en la API de Mercado Pago.
// La función de la base vuelve a revisar estado, moneda y monto.
// Lanza un error si la base falla (el webhook responde 500 y Mercado Pago reintenta).
export async function confirmarPago(datos: {
  pedidoId: string;
  cobroId: string;
  estadoMp: string;
  montoCentavos: number | null;
  moneda: string | null;
}): Promise<ResultadoPago> {
  const { data, error } = await clienteServicio().rpc("confirmar_pago", {
    p_pedido: datos.pedidoId,
    p_pago_id: datos.cobroId,
    p_estado_mp: datos.estadoMp,
    p_monto_centavos: datos.montoCentavos,
    p_moneda: datos.moneda,
  });
  if (error) {
    registrarError("pedidos/confirmar_pago", error, { pedido: datos.pedidoId, cobro: datos.cobroId });
    throw new Error("No se pudo confirmar el pago.");
  }
  if (!(RESULTADOS_PAGO as readonly string[]).includes(data as string)) {
    // Se registra la respuesta exacta si es un texto corto y seguro.
    registrarError("pedidos/confirmar_pago/respuesta_inesperada", undefined, {
      pedido: datos.pedidoId,
      cobro: datos.cobroId,
      confirmar_pago:
        typeof data === "string" && /^[a-z_]{1,40}$/.test(data) ? data : `(${typeof data})`,
    });
    throw new Error("Respuesta inesperada al confirmar el pago.");
  }
  return data as ResultadoPago;
}

// ── Pedido pendiente (aviso, "Completar pago", límite) ─────────────────
// La orden de Mercado Pago vence entre 1 y 2 minutos antes que el pedido
// (vencimientoOrden). Se cuenta contra esa hora: con menos de 1 minuto útil
// ya no se ofrece pagar.
const ADELANTO_ORDEN_MS = 120_000;
export const MARGEN_PENDIENTE_MS = ADELANTO_ORDEN_MS + 60_000;
// Qué se puede hacer con el pedido pendiente, según el ÚLTIMO estado de la
// orden de Mercado Pago guardado en la base (mp_estado, que pone
// confirmar_pago al consultar la orden). Se decide por ese dato, no por
// suposición:
// - "en_proceso" (processing / in_process): el pago se está procesando. NO
//   se ofrece pagar otra vez ni cancelar; se explica y se enlaza al estado.
// - "rechazado" (failed / canceled / expired): esa orden ya no se puede
//   pagar. Se ofrece "Cancelar y volver a intentar".
// - "pagable" (sin estado, created, action_required...): "Completar pago"
//   con el enlace guardado, si le queda tiempo y el enlace es válido.
export const MP_EN_PROCESO = new Set(["processing", "in_process"]);
export const MP_CERRADA = new Set(["failed", "canceled", "expired"]);

type BasePendiente = { id: string; numero: number; venceEn: string; mpEstado: string | null };
export type PedidoPendiente =
  | (BasePendiente & {
      situacion: "pagable";
      // Minutos completos que le quedan a la orden de Mercado Pago (mínimo 1).
      minutos: number;
      ordenId: string;
      // Enlace de pago guardado, revisado otra vez con la regla de la base.
      checkoutUrl: string;
    })
  | (BasePendiente & { situacion: "rechazado" | "en_proceso" });

type FilaPendiente = {
  id: string;
  numero: number;
  estado: EstadoPedido;
  vence_en: string;
  mp_orden_id: string | null;
  mp_checkout_url: string | null;
  mp_estado: string | null;
  email: string;
  telefono: string;
};

async function leerPendiente(pedidoId: string): Promise<FilaPendiente | null> {
  const { data, error } = await clienteServicio()
    .from("pedidos")
    .select("id, numero, estado, vence_en, mp_orden_id, mp_checkout_url, mp_estado, email, telefono")
    .eq("id", pedidoId)
    .returns<FilaPendiente[]>()
    .maybeSingle();
  if (error) {
    registrarError("pedidos/obtener_pendiente", error, { pedido: pedidoId });
    throw new Error("No se pudo leer el pedido.");
  }
  return data ?? null;
}

export function comoPendiente(
  fila: Pick<FilaPendiente, "id" | "numero" | "estado" | "vence_en" | "mp_orden_id" | "mp_checkout_url" | "mp_estado"> | null,
  ahoraMs: number,
): PedidoPendiente | null {
  if (!fila || fila.estado !== "pendiente_pago") return null;
  const base = { id: fila.id, numero: fila.numero, venceEn: fila.vence_en, mpEstado: fila.mp_estado };
  // Estos dos se muestran mientras el pedido siga pendiente, aunque esté
  // por vencer (cancelar siempre se puede; en proceso hay que explicarlo).
  if (fila.mp_estado && MP_EN_PROCESO.has(fila.mp_estado)) return { ...base, situacion: "en_proceso" };
  if (fila.mp_estado && MP_CERRADA.has(fila.mp_estado)) return { ...base, situacion: "rechazado" };
  const restante = Date.parse(fila.vence_en) - ahoraMs;
  if (!Number.isFinite(restante) || restante <= MARGEN_PENDIENTE_MS) return null;
  if (!fila.mp_orden_id || !esUrlCheckoutMp(fila.mp_checkout_url)) return null;
  return {
    ...base,
    situacion: "pagable",
    minutos: Math.max(1, Math.floor((restante - ADELANTO_ORDEN_MS) / 60_000)),
    ordenId: fila.mp_orden_id,
    checkoutUrl: fila.mp_checkout_url,
  };
}

// true si a un pedido con este vence_en todavía le queda tiempo para pagar.
export function quedaTiempoParaPagar(venceEn: string, ahoraMs: number = Date.now()): boolean {
  return Date.parse(venceEn) - ahoraMs > MARGEN_PENDIENTE_MS;
}

// El pedido, si sigue pendiente, no ha vencido y tiene un enlace de pago
// válido. null en cualquier otro caso. Sin datos personales.
export async function obtenerPedidoPendiente(
  pedidoId: string,
  ahoraMs: number = Date.now(),
): Promise<PedidoPendiente | null> {
  return comoPendiente(await leerPendiente(pedidoId), ahoraMs);
}

// Igual, pero solo si el pedido es del mismo correo o teléfono que se
// escribió en el checkout (para el mensaje de limite_pendientes). El correo
// y el teléfono solo se COMPARAN aquí; nunca se devuelven ni se registran.
export async function obtenerPedidoPendienteDeContacto(
  pedidoId: string,
  contacto: { email: string; telefono: string },
  ahoraMs: number,
): Promise<PedidoPendiente | null> {
  const fila = await leerPendiente(pedidoId);
  if (!fila) return null;
  const mismo =
    fila.email === contacto.email.trim().toLowerCase() || fila.telefono === contacto.telefono.trim();
  return mismo ? comoPendiente(fila, ahoraMs) : null;
}

// ── Correo de confirmación de pago (0005) ───────────────────────────────
// reclamar: true UNA sola vez (atómico) si el pedido está pagado y su correo
// no se ha enviado. marcar: el envío salió bien. liberar: falló, se podrá
// reintentar. Si la base falla, se registra el código y se devuelve false
// (el correo nunca hace fallar el webhook ni la página).
async function rpcCorreo(
  funcion:
    | "reclamar_correo_pago"
    | "marcar_correo_pago_enviado"
    | "liberar_correo_pago"
    | "reclamar_correo_envio"
    | "marcar_correo_envio_enviado"
    | "liberar_correo_envio"
    | "reclamar_correo_proceso"
    | "marcar_correo_proceso_enviado"
    | "liberar_correo_proceso",
  pedidoId: string,
): Promise<boolean> {
  try {
    const { data, error } = await clienteServicio().rpc(funcion, { p_pedido: pedidoId });
    if (error) {
      registrarError(`pedidos/${funcion}`, error, { pedido: pedidoId });
      return false;
    }
    return data === true;
  } catch (error) {
    registrarError(`pedidos/${funcion}`, error, { pedido: pedidoId });
    return false;
  }
}

export const reclamarCorreoPago = (id: string) => rpcCorreo("reclamar_correo_pago", id);
export const marcarCorreoPagoEnviado = (id: string) => rpcCorreo("marcar_correo_pago_enviado", id);
export const liberarCorreoPago = (id: string) => rpcCorreo("liberar_correo_pago", id);

// Lo único que necesita el correo: el correo del comprador (para mandarlo,
// nunca se registra) y el pedido sin datos personales. Sin nombre, teléfono
// ni dirección.
export type DatosCorreoPago = { email: string; pedido: PedidoPublico };

export async function obtenerDatosCorreoPago(pedidoId: string): Promise<DatosCorreoPago | null> {
  const { data, error } = await clienteServicio()
    .from("pedidos")
    .select("email")
    .eq("id", pedidoId)
    .returns<{ email: string }[]>()
    .maybeSingle();
  if (error) {
    registrarError("pedidos/obtener_correo", error, { pedido: pedidoId });
    throw new Error("No se pudo leer el pedido.");
  }
  if (!data) return null;
  const pedido = await obtenerPedidoPublico(pedidoId);
  return pedido ? { email: data.email, pedido } : null;
}

// ── Correo "tu pedido va en camino" (0008) ──────────────────────────────
// Igual que el de pago: reclamar (una sola vez, atómico) -> enviar ->
// marcar o liberar. Solo service_role.
export const reclamarCorreoEnvio = (id: string) => rpcCorreo("reclamar_correo_envio", id);
export const marcarCorreoEnvioEnviado = (id: string) => rpcCorreo("marcar_correo_envio_enviado", id);
export const liberarCorreoEnvio = (id: string) => rpcCorreo("liberar_correo_envio", id);

// Lo único que necesita el correo de envío: el correo del comprador (para
// mandarlo; nunca se registra), el número, la paquetería y la guía. Sin
// nombre, teléfono ni dirección.
export type DatosCorreoEnvio = {
  email: string;
  id: string;
  numero: number;
  paqueteria: string;
  guia: string;
};

export async function obtenerDatosCorreoEnvio(pedidoId: string): Promise<DatosCorreoEnvio | null> {
  const { data, error } = await clienteServicio()
    .from("pedidos")
    .select("id, email, numero, paqueteria, guia, estado")
    .eq("id", pedidoId)
    .returns<{ id: string; email: string; numero: number; paqueteria: string | null; guia: string | null; estado: string }[]>()
    .maybeSingle();
  if (error) {
    registrarError("pedidos/obtener_correo_envio", error, { pedido: pedidoId });
    throw new Error("No se pudo leer el pedido.");
  }
  if (!data || data.estado !== "enviado" || !data.paqueteria || !data.guia) return null;
  return { id: data.id, email: data.email, numero: data.numero, paqueteria: data.paqueteria, guia: data.guia };
}

// ── Correo "tu pago está en proceso" (0009) ─────────────────────────────
// Una sola vez por pedido, cuando Mercado Pago dice processing/in_process.
export const reclamarCorreoProceso = (id: string) => rpcCorreo("reclamar_correo_proceso", id);
export const marcarCorreoProcesoEnviado = (id: string) => rpcCorreo("marcar_correo_proceso_enviado", id);
export const liberarCorreoProceso = (id: string) => rpcCorreo("liberar_correo_proceso", id);

// Solo el correo (para mandarlo; nunca se registra), el id y el número.
export async function obtenerDatosCorreoProceso(
  pedidoId: string,
): Promise<{ email: string; id: string; numero: number } | null> {
  const { data, error } = await clienteServicio()
    .from("pedidos")
    .select("id, email, numero")
    .eq("id", pedidoId)
    .returns<{ id: string; email: string; numero: number }[]>()
    .maybeSingle();
  if (error) {
    registrarError("pedidos/obtener_correo_proceso", error, { pedido: pedidoId });
    throw new Error("No se pudo leer el pedido.");
  }
  return data ?? null;
}
