import "server-only";

// Capa de pedidos: la ÚNICA parte del código que usa la llave secreta de
// Supabase. Llama a las funciones de 0003_pedidos.sql y lee pedidos.
//
// Registro de errores: solo el código del error y ids propios (pedido, pago),
// nunca el objeto de error completo ni datos personales (ver registro.ts).

import type { LineaCarrito } from "@/lib/carrito/reglas";
import { costoEnvioCentavos } from "@/lib/envio";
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

// Guarda el id de la orden de Mercado Pago (una sola vez).
export async function registrarOrden(pedidoId: string, ordenId: string): Promise<boolean> {
  const { data, error } = await clienteServicio().rpc("registrar_orden", {
    p_pedido: pedidoId,
    p_orden_id: ordenId,
  });
  if (error) {
    registrarError("pedidos/registrar_orden", error, { pedido: pedidoId, orden: ordenId });
    return false;
  }
  return data === true;
}

export async function cancelarPedidoPendiente(pedidoId: string): Promise<void> {
  const { error } = await clienteServicio().rpc("cancelar_pedido_pendiente", {
    p_pedido: pedidoId,
  });
  if (error) registrarError("pedidos/cancelar", error, { pedido: pedidoId });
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
      "id, numero, estado, subtotal_centavos, envio_centavos, total_centavos, vence_en, mp_orden_id, mp_estado, requiere_revision, pedido_items (slug, nombre, tipo, cantidad, precio_unitario_centavos, subtotal_centavos)",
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
