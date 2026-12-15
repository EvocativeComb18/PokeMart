"use client";

// Espera la confirmación de un pedido pendiente sin recargar la página.
//
// - Cada 4 segundos pregunta al SERVIDOR el estado del pedido en la base
//   (ahí lo actualiza el webhook).
// - Cada 18 segundos, como máximo, le pide además que consulte la orden a
//   Mercado Pago (el servidor también lo limita).
// - Se detiene con la pestaña oculta y sigue al volver, hasta completar
//   unos 2 minutos desde que se abrió la página.
// - La URL nunca decide nada: el caso lo calcula el servidor.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { consultarEstadoPago } from "@/app/checkout/resultado/acciones";
import type { CasoResultado } from "@/lib/mercadopago/caso-resultado";
import { CompletarSiFalta } from "./completar-si-falta";
import { BotonCancelarYReintentar, PagoEnProceso } from "./pedido-pendiente";
import { Acciones, Mensaje } from "./mensaje-resultado";
import { VaciarCarrito } from "./vaciar-carrito";

const CADA_MS = 4_000;
const MP_CADA_MS = 18_000;
const DURACION_MS = 120_000;

// tiempo_agotado: pasaron ~2 minutos sin una respuesta concluyente.
type Vista = CasoResultado | "tiempo_agotado";

export function EsperarConfirmacion({
  pedidoId,
  numero,
  detalle,
  puedeCompletar,
  conCorreo,
}: {
  pedidoId: string;
  numero: number;
  detalle: ReactNode;
  // El servidor decidió que el pedido aún se puede pagar (lo vuelve a revisar al pulsar).
  puedeCompletar: boolean;
  // Hay correo configurado (si no, los textos no prometen un correo).
  conCorreo: boolean;
}) {
  const completar = puedeCompletar ? <CompletarSiFalta pedidoId={pedidoId} /> : null;
  const [vista, setVista] = useState<Vista>("confirmando");
  // Si el pedido sigue sin pagar (lo dice el servidor en cada consulta).
  const [siguePendiente, setSiguePendiente] = useState(true);
  const inicio = useRef(0);
  const ultimaMp = useRef(0);

  useEffect(() => {
    // La página acaba de consultar a Mercado Pago al cargar.
    inicio.current = Date.now();
    ultimaMp.current = Date.now();
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let activo = true;
    let enCurso = false;

    const programar = () => {
      clearTimeout(temporizador);
      if (activo && document.visibilityState === "visible") {
        temporizador = setTimeout(consultar, CADA_MS);
      }
    };

    const consultar = async () => {
      if (!activo || enCurso || document.visibilityState !== "visible") return;
      if (Date.now() - inicio.current >= DURACION_MS) {
        activo = false;
        setVista("tiempo_agotado");
        return;
      }
      enCurso = true;
      const pedirMp = Date.now() - ultimaMp.current >= MP_CADA_MS;
      if (pedirMp) ultimaMp.current = Date.now();
      try {
        const r = await consultarEstadoPago(pedidoId, pedirMp);
        if (activo && r.caso !== "confirmando") {
          activo = false;
          setSiguePendiente(r.pendiente === true);
          setVista(r.caso);
          return;
        }
      } catch {
        // Error de red: se intenta en la siguiente vuelta.
      } finally {
        enCurso = false;
      }
      programar();
    };

    const alCambiarVisibilidad = () => {
      if (document.visibilityState === "visible") programar();
      else clearTimeout(temporizador);
    };

    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    programar();
    return () => {
      activo = false;
      clearTimeout(temporizador);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, [pedidoId]);

  switch (vista) {
    case "pagado":
      return (
        <Mensaje titulo="¡Gracias! Tu pago se confirmó.">
          Tu pedido #{numero} está pagado.{" "}
          {conCorreo ? "Te enviaremos la confirmación a tu correo." : "Guarda tu número de pedido."}
          <VaciarCarrito />
          {detalle}
          <Acciones />
        </Mensaje>
      );
    case "revision":
      return (
        <Mensaje titulo="Recibimos tu pago y lo estamos revisando.">
          Te contactaremos pronto sobre tu pedido #{numero}. No vuelvas a pagar.
          <VaciarCarrito />
          {detalle}
          <Acciones />
        </Mensaje>
      );
    case "sin_cargo":
      return (
        <Mensaje titulo="El pago no se completó.">
          No se hizo ningún cargo.{" "}
          {siguePendiente
            ? "Mercado Pago rechazó el pago o cerró la orden, así que ese intento ya no se puede reanudar. Cancela este pedido y vuelve a intentarlo con tus mismos productos."
            : "Las piezas de este pedido se liberaron; si quieres, vuelve a armar tu carrito."}
          {siguePendiente && <BotonCancelarYReintentar pedidoId={pedidoId} numero={numero} />}
          {detalle}
          <Acciones carrito />
        </Mensaje>
      );
    case "inactivo":
      return (
        <Mensaje titulo="Este pedido ya no está activo.">
          El tiempo para pagar el pedido #{numero} terminó y las piezas se liberaron. Si
          pagaste, no vuelvas a pagar: escríbenos con tu número de pedido.
          {detalle}
          <Acciones carrito />
        </Mensaje>
      );
    case "no_identificado":
      return (
        <Mensaje titulo="No pudimos identificar este pago.">
          Si pagaste, no vuelvas a pagar: escríbenos con el número de operación de Mercado
          Pago y lo revisamos.
          <Acciones />
        </Mensaje>
      );
    case "en_proceso":
      // Mercado Pago dijo que el pago se está procesando: nunca "Completar pago".
      return (
        <section className="max-w-[640px]">
          <h1 className="text-[clamp(28px,4vw,40px)] leading-[1.15] font-bold tracking-[-0.02em]">
            Tu pago está en proceso.
          </h1>
          <div className="mt-4 text-[17px] leading-relaxed">
            <PagoEnProceso pedidoId={pedidoId} numero={numero} conCorreo={conCorreo} />
          </div>
          {detalle}
          <Acciones />
        </section>
      );
    case "cancelado_por_tienda":
      return (
        <Mensaje titulo="Tu pedido fue cancelado.">
          La tienda canceló el pedido #{numero} y no se enviará. El reembolso de tu pago se hace a
          través de Mercado Pago. No vuelvas a pagar este pedido.
          {detalle}
          <Acciones />
        </Mensaje>
      );
    case "tiempo_agotado":
      return (
        <Mensaje titulo="Todavía no vemos tu pago confirmado.">
          Si ya pagaste, no vuelvas a pagar: puede tardar unos minutos.{" "}
          {conCorreo
            ? "Si se acredita, te enviaremos la confirmación por correo."
            : "Vuelve a abrir esta página más tarde para ver el estado."}{" "}
          Tu pedido es el #{numero}.{" "}
          <a href={`/checkout/resultado?pedido=${pedidoId}`} className="text-accent hover:underline">
            Ver el estado de mi pedido
          </a>
          {completar}
          {detalle}
          <Acciones />
        </Mensaje>
      );
    default:
      return (
        <Mensaje titulo="Estamos confirmando tu pago…">
          <span role="status">
            Tu pedido #{numero} todavía no aparece como pagado. Esta página se actualiza sola;
            si ya pagaste, no vuelvas a pagar.
          </span>
          {completar}
          {detalle}
        </Mensaje>
      );
  }
}
