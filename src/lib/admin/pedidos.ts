import "server-only";

// Pedidos para el panel de admin, con la SESIÓN del admin (RLS de 0003:
// solo is_admin() lee pedidos; nadie escribe directo). Las acciones usan las
// funciones de 0008 (admin_*), que revisan is_admin() por dentro.
// NO se usa la llave secreta (service_role).
//
// Datos personales (nombre, correo, teléfono, dirección): solo los lee
// obtenerPedidoAdmin para la pantalla de detalle. Nunca van a los registros:
// registrarError solo lleva códigos e ids.

import { registrarError } from "@/lib/registro";
import { createClient } from "@/lib/supabase/server";

export type FiltroPedidos = "todos" | "por_enviar" | "en_revision" | "pendientes" | "enviados" | "cancelados";
export const FILTROS_PEDIDOS: { valor: FiltroPedidos; etiqueta: string }[] = [
  { valor: "por_enviar", etiqueta: "Por enviar" },
  { valor: "en_revision", etiqueta: "En revisión" },
  { valor: "pendientes", etiqueta: "Sin pagar" },
  { valor: "enviados", etiqueta: "Enviados" },
  { valor: "cancelados", etiqueta: "Cancelados" },
  { valor: "todos", etiqueta: "Todos" },
];
export const LIMITE_PEDIDOS_ADMIN = 100;

// Lista: SIN datos personales (número, fechas, estado, totales).
export type PedidoLista = {
  id: string;
  numero: number;
  estado: string;
  total_centavos: number;
  requiere_revision: boolean;
  creado_en: string;
  pagado_en: string | null;
};

export async function listarPedidosAdmin(filtro: FiltroPedidos): Promise<PedidoLista[]> {
  const supabase = await createClient();
  let q = supabase
    .from("pedidos")
    .select("id, numero, estado, total_centavos, requiere_revision, creado_en, pagado_en")
    .order("creado_en", { ascending: false })
    .limit(LIMITE_PEDIDOS_ADMIN);
  // Por enviar: pagado, sin revisión y con el pago AÚN aprobado (un pedido
  // reembolsado y resuelto no se puede enviar; ver admin_marcar_enviado).
  if (filtro === "por_enviar") {
    q = q.eq("estado", "pagado").eq("requiere_revision", false).eq("mp_estado", "approved");
  }
  if (filtro === "en_revision") q = q.eq("requiere_revision", true);
  if (filtro === "pendientes") q = q.eq("estado", "pendiente_pago");
  if (filtro === "enviados") q = q.eq("estado", "enviado");
  if (filtro === "cancelados") q = q.eq("estado", "cancelado");
  const { data, error } = await q.returns<PedidoLista[]>();
  if (error) {
    registrarError("admin/pedidos/listar", error);
    throw new Error("No se pudieron leer los pedidos.");
  }
  return data ?? [];
}

export type EventoPedido = { id: number; accion: string; detalle: string; creado_en: string };

export type PedidoDetalle = PedidoLista & {
  nombre: string;
  email: string;
  telefono: string;
  calle_numero: string;
  colonia: string;
  codigo_postal: string;
  ciudad: string;
  estado_republica: string;
  referencias: string;
  subtotal_centavos: number;
  envio_centavos: number;
  vence_en: string;
  cancelado_en: string | null;
  enviado_en: string | null;
  mp_orden_id: string | null;
  mp_estado: string | null;
  motivo_revision: string | null;
  paqueteria: string | null;
  guia: string | null;
  nota_revision: string | null;
  revision_resuelta_en: string | null;
  correo_pago_enviado_en: string | null;
  correo_envio_enviado_en: string | null;
  pedido_items: { slug: string; nombre: string; cantidad: number; precio_unitario_centavos: number; subtotal_centavos: number }[];
  eventos: EventoPedido[];
  // Columna de la 0009; null si no hay motivo o la 0009 aún no se aplica.
  motivo_cancelacion: string | null;
};

const COLUMNAS_DETALLE =
  "id, numero, estado, total_centavos, requiere_revision, creado_en, pagado_en, nombre, email, telefono, calle_numero, colonia, codigo_postal, ciudad, estado_republica, referencias, subtotal_centavos, envio_centavos, vence_en, cancelado_en, enviado_en, mp_orden_id, mp_estado, motivo_revision, paqueteria, guia, nota_revision, revision_resuelta_en, correo_pago_enviado_en, correo_envio_enviado_en, pedido_items (slug, nombre, cantidad, precio_unitario_centavos, subtotal_centavos)";

export async function obtenerPedidoAdmin(id: string): Promise<PedidoDetalle | null> {
  const supabase = await createClient();
  const [pedido, eventos] = await Promise.all([
    supabase
      .from("pedidos")
      .select(COLUMNAS_DETALLE)
      .eq("id", id)
      .returns<Omit<PedidoDetalle, "eventos">[]>()
      .maybeSingle(),
    supabase
      .from("pedidos_eventos")
      .select("id, accion, detalle, creado_en")
      .eq("pedido_id", id)
      .order("creado_en", { ascending: true })
      .limit(100)
      .returns<EventoPedido[]>(),
  ]);
  if (pedido.error || eventos.error) {
    registrarError("admin/pedidos/obtener", pedido.error ?? eventos.error, { pedido: id });
    throw new Error("No se pudo leer el pedido.");
  }
  if (!pedido.data) return null;
  return { ...pedido.data, eventos: eventos.data ?? [], motivo_cancelacion: await leerMotivoCancelacion(id) };
}

// Aparte, para no romper el detalle si la 0009 aún no se aplica (la columna
// no existe): en ese caso, o con cualquier error, devuelve null.
async function leerMotivoCancelacion(id: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pedidos")
    .select("motivo_cancelacion")
    .eq("id", id)
    .returns<{ motivo_cancelacion: string | null }[]>()
    .maybeSingle();
  if (error) return null;
  return data?.motivo_cancelacion ?? null;
}

export type Contadores = {
  pendientes_pago: number;
  por_enviar: number;
  en_revision: number;
  enviados: number;
  productos_publicados: number;
  productos_borrador: number;
};

export async function contadoresAdmin(): Promise<Contadores | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_contadores");
  if (error || typeof data !== "object" || data === null) {
    registrarError("admin/contadores", error ?? undefined);
    return null;
  }
  const d = data as Record<string, unknown>;
  const n = (k: string) => (Number.isInteger(d[k]) ? (d[k] as number) : 0);
  // admin_contadores (0008) cuenta "por enviar" sin mirar mp_estado; aquí se
  // cuenta igual que el filtro de la lista (pago aún aprobado).
  const porEnviar = await supabase
    .from("pedidos")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pagado")
    .eq("requiere_revision", false)
    .eq("mp_estado", "approved");
  return {
    pendientes_pago: n("pendientes_pago"),
    por_enviar: porEnviar.error ? n("por_enviar") : (porEnviar.count ?? 0),
    en_revision: n("en_revision"),
    enviados: n("enviados"),
    productos_publicados: n("productos_publicados"),
    productos_borrador: n("productos_borrador"),
  };
}

// ── Acciones (funciones de 0008) ────────────────────────────────────────
// Devuelven el texto EXACTO de la función si es uno conocido; si no,
// "no_autorizado", "datos_invalidos" o "error".
export async function llamarAccionPedido(
  funcion: "admin_marcar_enviado" | "admin_corregir_guia" | "admin_resolver_revision" | "admin_cancelar_pedido_pagado",
  args: Record<string, string>,
  conocidas: readonly string[],
): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(funcion, args);
  if (error) {
    if (error.code === "42501") return "no_autorizado";
    if (error.code === "P0001" && error.message === "datos_invalidos") return "datos_invalidos";
    if (error.code === "23514") return "datos_invalidos";
    registrarError(`admin/pedidos/${funcion}`, error, { pedido: args.p_pedido });
    return "error";
  }
  return typeof data === "string" && conocidas.includes(data) ? data : "error";
}
