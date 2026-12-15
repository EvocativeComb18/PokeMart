"use server";

// Server Actions del panel sobre pedidos. Cada una vuelve a llamar
// verificarAdmin() (dentro del núcleo) antes de leer el formulario; las
// funciones de la base (0008) vuelven a revisar is_admin().

import { after } from "next/server";
import { redirect } from "next/navigation";
import {
  cancelarPagadoCon,
  corregirGuiaCon,
  marcarEnviadoCon,
  reenviarCorreoEnvioCon,
  resolverRevisionCon,
  type DependenciasPedido,
} from "@/lib/admin/acciones-pedido";
import { llamarAccionPedido } from "@/lib/admin/pedidos";
import { verificarAdmin } from "@/lib/auth";
import { esUuid } from "@/lib/carrito/reglas";
import { enviarCorreoEnvio } from "@/lib/correo/aviso-envio";

export type EstadoAccionPedido = { error?: string };

const reales: DependenciasPedido = {
  verificarAdmin,
  llamar: llamarAccionPedido,
  // Se manda DESPUÉS de responder: la pantalla no espera a Resend.
  programarCorreoEnvio: (id) => after(() => enviarCorreoEnvio(id)),
};

function destino(formData: FormData, aviso: string): string {
  const v = formData.get("pedido");
  const id = typeof v === "string" && esUuid(v.toLowerCase()) ? v.toLowerCase() : "";
  return `/admin/pedidos/${id}?aviso=${aviso}`;
}

export async function marcarEnviado(_a: EstadoAccionPedido, formData: FormData): Promise<EstadoAccionPedido> {
  const r = await marcarEnviadoCon(reales, formData);
  if (!r.ok) return { error: r.error };
  redirect(destino(formData, r.aviso));
}

export async function corregirGuia(_a: EstadoAccionPedido, formData: FormData): Promise<EstadoAccionPedido> {
  const r = await corregirGuiaCon(reales, formData);
  if (!r.ok) return { error: r.error };
  redirect(destino(formData, r.aviso));
}

export async function resolverRevision(_a: EstadoAccionPedido, formData: FormData): Promise<EstadoAccionPedido> {
  const r = await resolverRevisionCon(reales, formData);
  if (!r.ok) return { error: r.error };
  redirect(destino(formData, r.aviso));
}

export async function reenviarCorreoEnvio(_a: EstadoAccionPedido, formData: FormData): Promise<EstadoAccionPedido> {
  const r = await reenviarCorreoEnvioCon(reales, formData);
  if (!r.ok) return { error: r.error };
  redirect(destino(formData, r.aviso));
}

export async function cancelarPagado(_a: EstadoAccionPedido, formData: FormData): Promise<EstadoAccionPedido> {
  const r = await cancelarPagadoCon(reales, formData);
  if (!r.ok) return { error: r.error };
  redirect(destino(formData, r.aviso));
}
