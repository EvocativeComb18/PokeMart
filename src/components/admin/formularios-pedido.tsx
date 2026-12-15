"use client";

// Formularios del detalle de pedido en el panel. Todo se valida y decide en
// el servidor (src/app/admin/pedidos/acciones.ts y las funciones de 0008).
// React escapa todo el texto que se muestra.

import { useActionState } from "react";
import {
  cancelarPagado,
  corregirGuia,
  marcarEnviado,
  reenviarCorreoEnvio,
  resolverRevision,
  type EstadoAccionPedido,
} from "@/app/admin/pedidos/acciones";

const ENTRADA = "mt-1 block w-full rounded-[12px] border border-line bg-surface-2 px-4 py-3 text-[17px] text-text";
const BOTON =
  "rounded-full bg-accent px-5 py-2.5 text-[15px] font-medium text-white hover:bg-accent-press disabled:opacity-60";

function MensajeError({ texto }: { texto?: string }) {
  return texto ? (
    <p role="alert" className="text-[13px] text-[#ff6961]">
      {texto}
    </p>
  ) : null;
}

function CamposEnvio({ paqueteria = "", guia = "" }: { paqueteria?: string; guia?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-[15px] text-[#c7c7cc]">
        Paquetería
        <input name="paqueteria" required maxLength={60} defaultValue={paqueteria} placeholder="Estafeta" className={ENTRADA} />
      </label>
      <label className="block text-[15px] text-[#c7c7cc]">
        Número de guía
        <input name="guia" required maxLength={60} defaultValue={guia} placeholder="1234567890" className={ENTRADA} />
      </label>
    </div>
  );
}

export function FormularioMarcarEnviado({ pedidoId, numero }: { pedidoId: string; numero: number }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccionPedido, FormData>(marcarEnviado, {});
  return (
    <form action={enviar} className="space-y-4">
      <input type="hidden" name="pedido" value={pedidoId} />
      <CamposEnvio />
      <p className="text-[13px] text-muted">Letras, números, espacios y guiones. Se le enviará al cliente por correo.</p>
      <label className="flex items-center gap-3 text-[15px]">
        <input type="checkbox" name="confirmo" value="si" required className="size-5" />
        Confirmo que el pedido #{numero} ya salió. Esto no se puede deshacer desde el panel.
      </label>
      <MensajeError texto={estado.error} />
      <button type="submit" disabled={enviando} className={BOTON}>
        {enviando ? "Guardando…" : "Marcar como enviado"}
      </button>
    </form>
  );
}

export function FormularioCorregirGuia({
  pedidoId,
  paqueteria,
  guia,
}: {
  pedidoId: string;
  paqueteria: string;
  guia: string;
}) {
  const [estado, enviar, enviando] = useActionState<EstadoAccionPedido, FormData>(corregirGuia, {});
  return (
    <form action={enviar} className="space-y-4">
      <input type="hidden" name="pedido" value={pedidoId} />
      <CamposEnvio paqueteria={paqueteria} guia={guia} />
      <p className="text-[13px] text-muted">Corregir no manda otro correo al cliente.</p>
      <MensajeError texto={estado.error} />
      <button type="submit" disabled={enviando} className={BOTON}>
        {enviando ? "Guardando…" : "Corregir guía"}
      </button>
    </form>
  );
}

export function FormularioResolverRevision({ pedidoId }: { pedidoId: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccionPedido, FormData>(resolverRevision, {});
  return (
    <form action={enviar} className="space-y-4">
      <input type="hidden" name="pedido" value={pedidoId} />
      <label className="block text-[15px] text-[#c7c7cc]">
        Nota (qué hiciste; por ejemplo, &quot;Reembolsado en Mercado Pago el 14/12&quot;)
        <textarea name="nota" required minLength={3} maxLength={300} rows={3} className={ENTRADA} />
      </label>
      <MensajeError texto={estado.error} />
      <button type="submit" disabled={enviando} className={BOTON}>
        {enviando ? "Guardando…" : "Marcar como resuelto"}
      </button>
    </form>
  );
}

export function FormularioReenviarCorreo({ pedidoId }: { pedidoId: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccionPedido, FormData>(reenviarCorreoEnvio, {});
  return (
    <form action={enviar} className="mt-4 space-y-2">
      <input type="hidden" name="pedido" value={pedidoId} />
      <MensajeError texto={estado.error} />
      <button type="submit" disabled={enviando} className="text-[15px] text-accent hover:underline disabled:opacity-60">
        {enviando ? "Programando…" : "Reenviar correo de envío al cliente"}
      </button>
    </form>
  );
}

export function FormularioCancelarPagado({ pedidoId, numero }: { pedidoId: string; numero: number }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccionPedido, FormData>(cancelarPagado, {});
  return (
    <form action={enviar} className="space-y-4">
      <input type="hidden" name="pedido" value={pedidoId} />
      <p className="text-[15px] text-[#c7c7cc]">
        Cancela el pedido #{numero} y devuelve sus piezas al inventario. <strong>Esto NO devuelve el
        dinero:</strong> el reembolso se hace en el panel de Mercado Pago, en el detalle de ese
        pago, antes o después de cancelar aquí.
      </p>
      <label className="block text-[15px] text-[#c7c7cc]">
        Motivo (solo para ti; no se muestra al cliente)
        <textarea name="motivo" required minLength={3} maxLength={300} rows={2} className={ENTRADA} />
      </label>
      <label className="flex items-center gap-3 text-[15px]">
        <input type="checkbox" name="confirmo" value="si" required className="size-5" />
        Ya hice o haré el reembolso en Mercado Pago; esto no devuelve el dinero.
      </label>
      <MensajeError texto={estado.error} />
      <button
        type="submit"
        disabled={enviando}
        className="rounded-full bg-[#ff453a]/80 px-5 py-2.5 text-[15px] font-medium text-white hover:bg-[#ff453a] disabled:opacity-60"
      >
        {enviando ? "Cancelando…" : "Cancelar pedido pagado"}
      </button>
    </form>
  );
}
