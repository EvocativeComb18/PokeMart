import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  FormularioCancelarPagado,
  FormularioCorregirGuia,
  FormularioMarcarEnviado,
  FormularioReenviarCorreo,
  FormularioResolverRevision,
} from "@/components/admin/formularios-pedido";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";
import { obtenerPedidoAdmin } from "@/lib/admin/pedidos";
import { ayudaRevision, ETIQUETA_ESTADO, ETIQUETA_EVENTO, fecha } from "@/lib/admin/textos-pedido";
import { esUuid } from "@/lib/carrito/reglas";
import { formatoMXN, textoEnvio } from "@/lib/dinero";

// Detalle del pedido: el ÚNICO lugar con dirección y teléfono del cliente.
// Solo admin (layout + requireAdmin aquí + RLS). noindex por el layout de
// /admin. Nada de esto va a los registros.

const AVISOS: Record<string, string> = {
  enviado: "Pedido marcado como enviado. El correo al cliente se manda en segundo plano.",
  guia_corregida: "Guía corregida.",
  revision_resuelta: "Revisión marcada como resuelta.",
  correo_programado: "Correo de envío programado. Recarga en un momento para ver si salió.",
  cancelado: "Pedido cancelado y piezas devueltas al inventario. Recuerda hacer el reembolso en Mercado Pago.",
};

export default async function PedidoAdminPage({ params, searchParams }: PageProps<"/admin/pedidos/[id]">) {
  const admin = await requireAdmin();
  const { id: crudo } = await params;
  const p = await searchParams;
  const id = crudo.toLowerCase();
  if (!esUuid(id)) notFound();
  const pedido = await obtenerPedidoAdmin(id);
  if (!pedido) notFound();
  const aviso = typeof p.aviso === "string" && Object.hasOwn(AVISOS, p.aviso) ? AVISOS[p.aviso] : undefined;

  const puedeEnviar = pedido.estado === "pagado" && !pedido.requiere_revision && pedido.mp_estado === "approved";

  return (
    <main className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <MenuAdmin email={admin.email} />
      <Link href="/admin/pedidos" className="mt-8 inline-block text-[15px] text-accent hover:underline">
        ← Pedidos
      </Link>
      <h1 className="mt-4 text-[32px] font-bold tracking-[-0.03em]">
        Pedido #{pedido.numero}{" "}
        <span className="text-[19px] font-normal text-muted">{ETIQUETA_ESTADO[pedido.estado] ?? pedido.estado}</span>
      </h1>
      {aviso && (
        <p role="status" className="mt-4 rounded-[18px] bg-[#30d158]/10 p-4 text-[15px]">
          {aviso}
        </p>
      )}

      {pedido.requiere_revision && (
        <Bloque titulo="En revisión">
          <p className="text-[#ffd60a]">Motivo: {pedido.motivo_revision ?? "sin motivo"}</p>
          <p className="mt-2">{ayudaRevision(pedido.motivo_revision)}</p>
          <div className="mt-4">
            <FormularioResolverRevision pedidoId={pedido.id} />
          </div>
        </Bloque>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Bloque titulo="Productos">
          <ul className="space-y-2">
            {pedido.pedido_items.map((i) => (
              <li key={i.slug} className="flex justify-between gap-3">
                <span>
                  {i.nombre} × {i.cantidad}
                </span>
                <span className="tabular-nums">{formatoMXN(i.subtotal_centavos)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1 border-t border-line pt-3">
            <Fila t="Envío" v={textoEnvio(pedido.envio_centavos)} />
            <Fila t="Total" v={formatoMXN(pedido.total_centavos)} />
          </dl>
        </Bloque>

        <Bloque titulo="Enviar a">
          <p>{pedido.nombre}</p>
          <p>{pedido.calle_numero}</p>
          <p>
            {pedido.colonia}, C.P. {pedido.codigo_postal}
          </p>
          <p>
            {pedido.ciudad}, {pedido.estado_republica}
          </p>
          {pedido.referencias && <p className="mt-2 text-muted">Referencias: {pedido.referencias}</p>}
          <p className="mt-3">Tel. {pedido.telefono}</p>
          <p>{pedido.email}</p>
        </Bloque>

        <Bloque titulo="Pago y fechas">
          <dl className="space-y-1">
            <Fila t="Creado" v={fecha(pedido.creado_en)} />
            <Fila t="Pagado" v={fecha(pedido.pagado_en)} />
            <Fila t="Enviado" v={fecha(pedido.enviado_en)} />
            <Fila t="Cancelado" v={fecha(pedido.cancelado_en)} />
            {pedido.motivo_cancelacion && <Fila t="Motivo de cancelación" v={pedido.motivo_cancelacion} />}
            <Fila t="Estado en Mercado Pago" v={pedido.mp_estado ?? "—"} />
            <Fila t="Orden de Mercado Pago" v={pedido.mp_orden_id ?? "—"} />
            <Fila t="Correo de pago" v={pedido.correo_pago_enviado_en ? "enviado" : "no enviado"} />
            <Fila t="Correo de envío" v={pedido.correo_envio_enviado_en ? "enviado" : "no enviado"} />
          </dl>
        </Bloque>

        <Bloque titulo="Envío">
          {pedido.estado === "enviado" ? (
            <>
              <dl className="mb-4 space-y-1">
                <Fila t="Paquetería" v={pedido.paqueteria ?? "—"} />
                <Fila t="Guía" v={pedido.guia ?? "—"} />
              </dl>
              <FormularioCorregirGuia pedidoId={pedido.id} paqueteria={pedido.paqueteria ?? ""} guia={pedido.guia ?? ""} />
              {!pedido.correo_envio_enviado_en && !pedido.requiere_revision && (
                <FormularioReenviarCorreo pedidoId={pedido.id} />
              )}
            </>
          ) : puedeEnviar ? (
            <FormularioMarcarEnviado pedidoId={pedido.id} numero={pedido.numero} />
          ) : (
            <p className="text-muted">
              {pedido.estado === "pagado"
                ? "No se puede enviar: el pedido está en revisión o su pago ya no está aprobado."
                : "Solo se envían pedidos pagados."}
            </p>
          )}
        </Bloque>
      </div>

      {pedido.estado === "pagado" && (
        <Bloque titulo="Cancelar pedido pagado">
          <FormularioCancelarPagado pedidoId={pedido.id} numero={pedido.numero} />
        </Bloque>
      )}

      {(pedido.nota_revision || pedido.eventos.length > 0) && (
        <Bloque titulo="Historial">
          {pedido.nota_revision && (
            <p className="mb-3">
              Última nota de revisión ({fecha(pedido.revision_resuelta_en)}): {pedido.nota_revision}
            </p>
          )}
          <ul className="space-y-1 text-[15px]">
            {pedido.eventos.map((e) => (
              <li key={e.id}>
                {fecha(e.creado_en)} · {ETIQUETA_EVENTO[e.accion] ?? e.accion}
                {e.detalle && <span className="text-muted"> · {e.detalle}</span>}
              </li>
            ))}
          </ul>
        </Bloque>
      )}
    </main>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-6 rounded-[22px] bg-surface p-6 text-[15px] md:mt-0">
      <h2 className="mb-3 text-[19px] font-semibold">{titulo}</h2>
      {children}
    </section>
  );
}

function Fila({ t, v }: { t: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{t}</dt>
      <dd className="text-right tabular-nums">{v}</dd>
    </div>
  );
}
