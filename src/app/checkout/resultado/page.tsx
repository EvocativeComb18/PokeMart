import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { VaciarCarrito } from "@/components/checkout/vaciar-carrito";
import { CONTENEDOR } from "@/components/contenedor";
import { formatoMXN } from "@/lib/dinero";
import { esUuid } from "@/lib/carrito/reglas";
import { ID_MP } from "@/lib/mercadopago/api";
import { procesarOrden, type ResultadoProceso } from "@/lib/mercadopago/procesar-orden";
import { obtenerPedidoPublico, type PedidoPublico } from "@/lib/pedidos/pedidos";

export const metadata: Metadata = {
  title: "Resultado del pago | Holo",
  robots: { index: false, follow: false },
};

// Página a la que Mercado Pago regresa a la persona (config.online de la orden).
//
// NO se confía en la URL para decidir nada: status=approved y demás
// parámetros se ignoran. La URL solo dice QUÉ revisar:
// - order_id (si Mercado Pago lo manda): esa orden se consulta en la API.
// - pedido (lo ponemos nosotros en las URLs de regreso): si no hay order_id,
//   se lee de la BASE la orden registrada para ese pedido y se consulta.
// En los dos casos el pedido se localiza por el external_reference DE LA
// ORDEN CONSULTADA, y si no coincide con el pedido o el external_reference
// de la URL, no se confirma nada.
// El detalle (productos y total, nunca datos personales) solo se muestra si
// la URL trae el uuid de ese mismo pedido (imposible de adivinar).
export default function ResultadoPage({ searchParams }: PageProps<"/checkout/resultado">) {
  return (
    <div className={`pt-8 pb-20 ${CONTENEDOR}`}>
      <Suspense
        fallback={
          <p className="text-muted" role="status">
            Confirmando tu pago…
          </p>
        }
      >
        <Resultado searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function uno(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" ? valor : undefined;
}

async function Resultado({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  const ordenUrl = uno(parametros.order_id);
  const pedidoUrl = uno(parametros.pedido)?.toLowerCase();
  const referenciaUrl = uno(parametros.external_reference)?.toLowerCase();

  const pedidoValido = pedidoUrl && esUuid(pedidoUrl) ? pedidoUrl : undefined;
  const referenciaValida = referenciaUrl && esUuid(referenciaUrl) ? referenciaUrl : undefined;
  // Si la URL trae dos pedidos distintos, algo no cuadra: no se revisa nada.
  const urlContradictoria =
    pedidoValido !== undefined && referenciaValida !== undefined && pedidoValido !== referenciaValida;
  const pedidoEsperado = pedidoValido ?? referenciaValida;

  let proceso: ResultadoProceso | null = null;
  let pedido: PedidoPublico | null = null;
  try {
    let ordenId: string | undefined =
      ordenUrl && ID_MP.test(ordenUrl) ? ordenUrl : undefined;
    // Opción A: sin order_id en la URL, la orden se toma de la BASE.
    if (!ordenId && pedidoValido && !urlContradictoria) {
      const guardado = await obtenerPedidoPublico(pedidoValido);
      ordenId = guardado?.mpOrdenId ?? undefined;
    }
    if (ordenId && !urlContradictoria) {
      proceso = await procesarOrden(ordenId, { pedidoEsperado });
      if (proceso.pedidoId) pedido = await obtenerPedidoPublico(proceso.pedidoId);
    }
  } catch {
    return (
      <Mensaje titulo="Estamos confirmando tu pago.">
        No pudimos consultar a Mercado Pago en este momento. Recarga esta página en un
        minuto. Si ya pagaste, no vuelvas a pagar.
      </Mensaje>
    );
  }

  // Sin orden que revisar (por ejemplo, la persona salió antes de pagar).
  if (!proceso) {
    return (
      <Mensaje titulo="El pago no se completó.">
        No se hizo ningún cargo. Tus piezas quedan apartadas unos minutos; puedes volver a
        intentarlo desde tu carrito.
        <Acciones carrito />
      </Mensaje>
    );
  }

  if (!pedido) {
    return (
      <Mensaje titulo="No pudimos identificar este pago.">
        Si pagaste y no ves tu pedido, escríbenos con el número de operación de Mercado
        Pago.
        <Acciones />
      </Mensaje>
    );
  }

  const mostrarDetalle = pedidoValido !== undefined && pedidoValido === pedido.id;
  const detalle = mostrarDetalle ? <Detalle pedido={pedido} /> : null;

  // Pago aprobado pero que Javi debe revisar (monto distinto, sin stock, doble cobro).
  if (
    proceso.estado === "monto_distinto" ||
    proceso.estado === "pagado_sin_stock" ||
    proceso.estado === "pago_duplicado"
  ) {
    return (
      <Mensaje titulo="Recibimos tu pago y lo estamos revisando.">
        Hubo algo que debemos confirmar a mano. Te escribiremos al correo que dejaste. No
        vuelvas a pagar.
        {detalle}
      </Mensaje>
    );
  }

  if (pedido.estado === "pagado" || pedido.estado === "enviado") {
    return (
      <Mensaje titulo="¡Gracias! Tu pago se confirmó.">
        Tu pedido #{pedido.numero} está pagado. Te avisaremos por correo cuando lo enviemos.
        <VaciarCarrito />
        {detalle}
        <Acciones />
      </Mensaje>
    );
  }

  if (pedido.estado === "cancelado") {
    return (
      <Mensaje titulo="Este pedido ya no está activo.">
        El tiempo para pagarlo terminó y las piezas se liberaron. Si quieres, vuelve a
        armar tu carrito.
        <Acciones carrito />
      </Mensaje>
    );
  }

  // Sigue pendiente: el pago está en proceso o fue rechazado.
  const rechazado = pedido.mpEstado === "rejected" || pedido.mpEstado === "cancelled";
  return (
    <Mensaje titulo={rechazado ? "Tu pago fue rechazado." : "Tu pago está en proceso."}>
      {rechazado
        ? "No se hizo ningún cargo. Puedes intentarlo de nuevo con otro medio de pago desde tu carrito."
        : "Mercado Pago todavía no lo confirma. Recarga esta página en unos minutos; no vuelvas a pagar."}
      {detalle}
      <Acciones carrito={rechazado} />
    </Mensaje>
  );
}

function Mensaje({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="max-w-[640px]">
      <h1 className="text-[clamp(28px,4vw,40px)] leading-[1.15] font-bold tracking-[-0.02em]">
        {titulo}
      </h1>
      <div className="mt-4 text-[17px] leading-relaxed text-[#c7c7cc]">{children}</div>
    </section>
  );
}

function Acciones({ carrito = false }: { carrito?: boolean }) {
  return (
    <div className="mt-8 flex flex-wrap gap-3">
      {carrito && (
        <Link
          href="/carrito"
          className="rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white hover:bg-accent-press"
        >
          Ir a mi carrito
        </Link>
      )}
      <Link
        href="/catalogo"
        className="rounded-full bg-white/10 px-6 py-3 text-[17px] font-medium text-white hover:bg-white/15"
      >
        Ver catálogo
      </Link>
    </div>
  );
}

function Detalle({ pedido }: { pedido: PedidoPublico }) {
  return (
    <div className="mt-8 rounded-[22px] bg-surface p-6 text-[15px] text-text">
      <h2 className="text-[19px] font-semibold">Pedido #{pedido.numero}</h2>
      <ul className="mt-4 space-y-2">
        {pedido.items.map((i) => (
          <li key={i.slug} className="flex justify-between gap-3">
            <span className="text-[#c7c7cc]">
              {i.nombre} × {i.cantidad}
            </span>
            <span className="tabular-nums">{formatoMXN(i.subtotalCentavos)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-4 space-y-2 border-t border-white/8 pt-4">
        <div className="flex justify-between">
          <dt className="text-[#c7c7cc]">Envío</dt>
          <dd className="tabular-nums">{formatoMXN(pedido.envioCentavos)}</dd>
        </div>
        <div className="flex justify-between text-[17px] font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatoMXN(pedido.totalCentavos)}</dd>
        </div>
      </dl>
    </div>
  );
}
