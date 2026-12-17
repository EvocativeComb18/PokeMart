"use client";

// Piezas del pedido pendiente en el navegador:
// - BotonCompletarPago: manda a pagar el pedido al enlace GUARDADO en la base
//   (lo decide el servidor; aquí solo viaja el uuid).
// - AvisoPedidoPendienteCliente: el aviso del pedido pendiente. El servidor
//   decide la situación con el mp_estado guardado:
//   · pagable: "Completar pago" y "Cancelar pedido";
//   · rechazado (failed/canceled/expired): mensaje y "Cancelar y volver a
//     intentar" (cancela y regresa a /checkout con el carrito intacto);
//   · en_proceso: explica que el pago se está procesando, que el pedido no
//     se prepara hasta que se acredite y que no pague otra vez; solo un
//     enlace al estado (nunca "Completar pago"). El mensaje de la cancelación se queda visible aunque el
//   aviso ya no tenga pedido (el servidor vuelve a pintar la página al borrar
//   la cookie).

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  cancelarPedido,
  cancelarYReintentar,
  completarPago,
  type EstadoCancelar,
  type EstadoCompletar,
} from "@/app/checkout/pendiente-acciones";

const BOTON_PRINCIPAL =
  "min-h-11 rounded-full bg-accent px-5 py-2.5 text-[15px] font-medium text-white hover:bg-accent-press disabled:opacity-60";
const BOTON_SECUNDARIO =
  "min-h-11 rounded-full bg-white/10 px-5 py-2.5 text-[15px] font-medium text-white hover:bg-white/15 disabled:opacity-60";

export function BotonCompletarPago({ pedidoId }: { pedidoId: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoCompletar, FormData>(completarPago, {});
  return (
    <form action={enviar} className="inline-flex flex-col gap-2">
      <input type="hidden" name="pedido" value={pedidoId} />
      <button type="submit" disabled={enviando} className={BOTON_PRINCIPAL}>
        {enviando ? "Abriendo Mercado Pago…" : "Completar pago"}
      </button>
      {estado.error && (
        <p role="alert" className="text-[13px] text-[#ff6961]">
          {estado.error}
        </p>
      )}
    </form>
  );
}

export type DatosAviso =
  | { situacion: "pagable"; pedidoId: string; numero: number; minutos: number }
  | { situacion: "rechazado" | "en_proceso"; pedidoId: string; numero: number; conCorreo: boolean };

function textoCancelacion(
  resultado: NonNullable<EstadoCancelar["resultado"]>,
  numero: number,
): string {
  switch (resultado) {
    case "cancelado":
      return `Cancelamos tu pedido #${numero} y liberamos sus piezas.`;
    case "ya_cancelado":
      return `Tu pedido #${numero} ya estaba cancelado y sus piezas se liberaron.`;
    case "ya_pagado":
      return `Tu pedido #${numero} ya estaba pagado, así que no lo cancelamos.`;
    case "revision":
      return `Recibimos un pago para tu pedido #${numero} y lo estamos revisando. No lo cancelamos; no vuelvas a pagar.`;
    case "en_proceso":
      return `Tu pago del pedido #${numero} se está procesando, así que no lo cancelamos. No vuelvas a pagar; revisa el estado en unos minutos.`;
    case "no_existe":
      return "No encontramos ese pedido.";
    case "no_autorizado":
      return "No pudimos cancelar este pedido desde aquí.";
    default:
      return "No pudimos cancelar ahora, intenta en un momento.";
  }
}

export function AvisoPedidoPendienteCliente({ datos }: { datos: DatosAviso | null }) {
  const [estado, enviar, enviando] = useActionState<EstadoCancelar, FormData>(cancelarPedido, {});
  const [estadoReintento, reintentar, reintentando] = useActionState<EstadoCancelar, FormData>(cancelarYReintentar, {});
  // El último pedido mostrado, para el mensaje aunque el aviso ya no tenga datos.
  const [ultimo, setUltimo] = useState(datos);
  if (datos && datos.pedidoId !== ultimo?.pedidoId) setUltimo(datos);
  const mostrado = datos ?? ultimo;

  if (!mostrado) return null;
  // Sin pedido pendiente y sin nada que contar: no se muestra nada.
  if (!datos && !estado.resultado) return null;

  const conEnlaceResultado =
    estado.resultado === "ya_pagado" ||
    estado.resultado === "en_proceso" ||
    estado.resultado === "revision";

  return (
    <section
      aria-label="Pedido sin pagar"
      className="mt-6 rounded-[22px] border border-accent/30 bg-accent/10 p-5 text-[15px]"
    >
      {datos?.situacion === "en_proceso" && <PagoEnProceso pedidoId={datos.pedidoId} numero={datos.numero} conCorreo={datos.conCorreo} />}
      {datos?.situacion === "rechazado" && (
        <>
          <p className="text-[17px] font-semibold">El pago de tu pedido #{datos.numero} no se completó.</p>
          <p className="mt-1 text-[#c7c7cc]">
            Mercado Pago rechazó el pago o cerró la orden, así que ese intento ya no se puede
            reanudar. No se hizo ningún cargo. Cancela este pedido y vuelve a intentarlo con tus
            mismos productos.
          </p>
          <form action={reintentar} className="mt-4">
            <input type="hidden" name="pedido" value={datos.pedidoId} />
            <button type="submit" disabled={reintentando} className={BOTON_PRINCIPAL}>
              {reintentando ? "Cancelando…" : "Cancelar y volver a intentar"}
            </button>
          </form>
          {estadoReintento.resultado && (
            <p role="status" className="mt-3">
              {textoCancelacion(estadoReintento.resultado, datos.numero)}
            </p>
          )}
        </>
      )}
      {datos?.situacion === "pagable" && (
        <>
          <p className="text-[17px] font-semibold">
            Tienes un pedido sin pagar (#{datos.numero}). Vence en {datos.minutos}{" "}
            {datos.minutos === 1 ? "minuto" : "minutos"}.
          </p>
          <p className="mt-1 text-[#c7c7cc]">
            Sus piezas están apartadas para ti. Si no lo pagas a tiempo, se liberan solas.
          </p>
          <div className="mt-4 flex flex-wrap items-start gap-3">
            <BotonCompletarPago pedidoId={datos.pedidoId} />
            <form action={enviar}>
              <input type="hidden" name="pedido" value={datos.pedidoId} />
              <button type="submit" disabled={enviando} className={BOTON_SECUNDARIO}>
                {enviando ? "Cancelando…" : "Cancelar pedido"}
              </button>
            </form>
          </div>
        </>
      )}
      {estado.resultado && (
        <p role="status" className={datos ? "mt-4" : ""}>
          {textoCancelacion(estado.resultado, mostrado.numero)}{" "}
          {conEnlaceResultado && (
            <Link
              href={`/checkout/resultado?pedido=${mostrado.pedidoId}`}
              className="text-accent hover:underline"
            >
              Ver estado del pedido
            </Link>
          )}
        </p>
      )}
    </section>
  );
}

// Pago en proceso: nunca "Completar pago" ni "Cancelar". Lo usan el aviso de
// /carrito y /checkout y la página de resultado.
export function PagoEnProceso({
  pedidoId,
  numero,
  conCorreo,
  enlace = true,
}: {
  pedidoId: string;
  numero: number;
  conCorreo: boolean;
  enlace?: boolean;
}) {
  return (
    <div role="status">
      <p className="text-[17px] font-semibold">El pago de tu pedido #{numero} está en proceso.</p>
      <p className="mt-1 text-[#c7c7cc]">
        Mercado Pago todavía lo está revisando. Tu pedido NO se prepara hasta que el pago se
        acredite. No vuelvas a pagar.{" "}
        {conCorreo
          ? "Si se acredita, te enviaremos la confirmación por correo; si hubiera algún problema con tu pedido, te contactaremos."
          : "Revisa el estado de tu pedido más tarde."}
      </p>
      {enlace && (
        <Link
          href={`/checkout/resultado?pedido=${pedidoId}`}
          className="mt-3 inline-block text-accent hover:underline"
        >
          Ver el estado de mi pedido
        </Link>
      )}
    </div>
  );
}

// "Cancelar y volver a intentar" suelto (página de resultado). El servidor
// exige que el pedido sea el de la cookie de este navegador.
export function BotonCancelarYReintentar({ pedidoId, numero }: { pedidoId: string; numero: number }) {
  const [estado, enviar, enviando] = useActionState<EstadoCancelar, FormData>(cancelarYReintentar, {});
  return (
    <form action={enviar} className="mt-6">
      <input type="hidden" name="pedido" value={pedidoId} />
      <button type="submit" disabled={enviando} className={BOTON_PRINCIPAL}>
        {enviando ? "Cancelando…" : "Cancelar y volver a intentar"}
      </button>
      {estado.resultado && (
        <p role="status" className="mt-3 text-[15px]">
          {textoCancelacion(estado.resultado, numero)}
        </p>
      )}
    </form>
  );
}
