import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EsperarConfirmacion } from "@/components/checkout/esperar-confirmacion";
import { Acciones, Mensaje } from "@/components/checkout/mensaje-resultado";
import { BotonCancelarYReintentar, PagoEnProceso } from "@/components/checkout/pedido-pendiente";
import { VaciarCarrito } from "@/components/checkout/vaciar-carrito";
import { CONTENEDOR } from "@/components/contenedor";
import { formatoMXN, textoEnvio } from "@/lib/dinero";
import { esUuid } from "@/lib/carrito/reglas";
import { ID_MP } from "@/lib/mercadopago/api";
import { casoResultado } from "@/lib/mercadopago/caso-resultado";
import { correoConfigurado } from "@/lib/correo/resend";
import { procesarOrden, type ResultadoProceso } from "@/lib/mercadopago/procesar-orden";
import {
  obtenerPedidoPublico,
  quedaTiempoParaPagar,
  type PedidoPublico,
} from "@/lib/pedidos/pedidos";
import { limitar, mensajeLimite } from "@/lib/limite-ip";
import { registrarInfo } from "@/lib/registro";
import { tituloPagina } from "@/config/marca";

export const metadata: Metadata = {
  title: tituloPagina("Resultado del pago"),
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
  // La hora se lee en cada petición (para saber si el pedido aún se puede pagar).
  await connection();
  // Límite por IP (cubeta resultado): cada visita consulta a Mercado Pago.
  const limite = await limitar("resultado");
  if (!limite.permitido) {
    return (
      <Mensaje titulo="Demasiadas consultas.">
        {mensajeLimite(limite)} Si ya pagaste, no vuelvas a pagar: recarga esta página en un
        momento.
      </Mensaje>
    );
  }
  const ordenUrl = uno(parametros.order_id);
  const pedidoUrl = uno(parametros.pedido)?.toLowerCase();
  const referenciaUrl = uno(parametros.external_reference)?.toLowerCase();

  const pedidoValido = pedidoUrl && esUuid(pedidoUrl) ? pedidoUrl : undefined;
  const referenciaValida = referenciaUrl && esUuid(referenciaUrl) ? referenciaUrl : undefined;
  // Si la URL trae dos pedidos distintos, algo no cuadra: no se revisa nada.
  const urlContradictoria =
    pedidoValido !== undefined && referenciaValida !== undefined && pedidoValido !== referenciaValida;
  const pedidoEsperado = pedidoValido ?? referenciaValida;
  // PENDIENTE de la prueba real: ¿Mercado Pago agrega order_id al regresar?
  // Solo "si"/"no" y el id del pedido (nada de la URL más).
  registrarInfo("resultado/regreso", {
    pedido: pedidoValido,
    con_order_id: ordenUrl === undefined ? "no" : ordenUrl && ID_MP.test(ordenUrl) ? "si" : "invalido",
  });

  let proceso: ResultadoProceso | null = null;
  let pedido: PedidoPublico | null = null;
  try {
    let ordenId: string | undefined =
      ordenUrl && ID_MP.test(ordenUrl) ? ordenUrl : undefined;
    // Opción A: sin order_id en la URL, la orden se toma de la BASE.
    if (!ordenId && pedidoValido && !urlContradictoria) {
      pedido = await obtenerPedidoPublico(pedidoValido);
      ordenId = pedido?.mpOrdenId ?? undefined;
    }
    if (!ordenId || urlContradictoria) {
      diagnosticarSinOrden(parametros, {
        urlContradictoria,
        pedidoValido,
        pedidoExiste: pedido !== null,
      });
    }
    if (ordenId && !urlContradictoria) {
      proceso = await procesarOrden(ordenId, { pedidoEsperado });
      // Se vuelve a leer: confirmar_pago pudo cambiarlo.
      pedido = proceso.pedidoId ? await obtenerPedidoPublico(proceso.pedidoId) : null;
    }
  } catch {
    return (
      <Mensaje titulo="Estamos confirmando tu pago…">
        No pudimos consultar a Mercado Pago en este momento. Recarga esta página en un
        minuto. Si ya pagaste, no vuelvas a pagar.
      </Mensaje>
    );
  }

  const caso = casoResultado(pedido, proceso);

  if (caso === "no_identificado" || !pedido) {
    return (
      <Mensaje titulo="No pudimos identificar este pago.">
        Si pagaste, no vuelvas a pagar: escríbenos con el número de operación de Mercado
        Pago y lo revisamos.
        <Acciones />
      </Mensaje>
    );
  }

  const mostrarDetalle = pedidoValido !== undefined && pedidoValido === pedido.id;
  const detalle = mostrarDetalle ? <Detalle pedido={pedido} /> : null;
  // "Completar pago": solo con el uuid de ESTE pedido en la URL, si sigue
  // pendiente, no ha vencido y la orden de Mercado Pago sigue esperando pago
  // (created o action_required; nunca en proceso, fallida, cancelada ni
  // vencida). El servidor lo vuelve a revisar todo al pulsarlo.
  const estadoOrden = proceso?.orden?.status;
  const puedeCompletar =
    mostrarDetalle &&
    pedido.estado === "pendiente_pago" &&
    quedaTiempoParaPagar(pedido.venceEn) &&
    estadoOrden !== undefined &&
    (estadoOrden === "created" || estadoOrden === "action_required");

  if (caso === "pagado") {
    return (
      <Mensaje titulo="¡Gracias! Tu pago se confirmó.">
        Tu pedido #{pedido.numero} está pagado.{" "}
        {correoConfigurado()
          ? "Te enviaremos la confirmación a tu correo."
          : "Guarda tu número de pedido."}
        <VaciarCarrito />
        {detalle}
        <Acciones />
      </Mensaje>
    );
  }

  if (caso === "revision") {
    return (
      <Mensaje titulo="Recibimos tu pago y lo estamos revisando.">
        Te contactaremos pronto sobre tu pedido #{pedido.numero}. No vuelvas a pagar.
        <VaciarCarrito />
        {detalle}
        <Acciones />
      </Mensaje>
    );
  }

  if (caso === "sin_cargo") {
    return (
      <Mensaje titulo="El pago no se completó.">
        No se hizo ningún cargo.{" "}
        {pedido.estado === "pendiente_pago"
          ? "Mercado Pago rechazó el pago o cerró la orden, así que ese intento ya no se puede reanudar. Cancela este pedido y vuelve a intentarlo con tus mismos productos."
          : "Las piezas de este pedido se liberaron; si quieres, vuelve a armar tu carrito."}
        {pedido.estado === "pendiente_pago" && mostrarDetalle && (
          <BotonCancelarYReintentar pedidoId={pedido.id} numero={pedido.numero} />
        )}
        {detalle}
        <Acciones carrito />
      </Mensaje>
    );
  }

  if (caso === "cancelado_por_tienda") {
    return (
      <Mensaje titulo="Tu pedido fue cancelado.">
        La tienda canceló el pedido #{pedido.numero} y no se enviará. El reembolso de tu pago se
        hace a través de Mercado Pago. No vuelvas a pagar este pedido.
        {detalle}
        <Acciones />
      </Mensaje>
    );
  }

  if (caso === "en_proceso") {
    return (
      <section className="max-w-[640px]">
        <h1 className="text-[clamp(28px,4vw,40px)] leading-[1.15] font-bold tracking-[-0.02em]">
          Tu pago está en proceso.
        </h1>
        <div className="mt-4 text-[17px] leading-relaxed">
          <PagoEnProceso
            pedidoId={pedido.id}
            numero={pedido.numero}
            conCorreo={correoConfigurado()}
            enlace={mostrarDetalle}
          />
        </div>
        {detalle}
        <Acciones />
      </section>
    );
  }

  if (caso === "inactivo") {
    return (
      <Mensaje titulo="Este pedido ya no está activo.">
        El tiempo para pagar el pedido #{pedido.numero} terminó y las piezas se liberaron.
        Si pagaste, no vuelvas a pagar: escríbenos con tu número de pedido.
        {detalle}
        <Acciones carrito />
      </Mensaje>
    );
  }

  // Pendiente, en proceso o sin poder consultar la orden. Si la URL trae el
  // uuid de este pedido, la página sigue consultando sola unos 2 minutos.
  if (mostrarDetalle) {
    return (
      <EsperarConfirmacion
        pedidoId={pedido.id}
        numero={pedido.numero}
        detalle={detalle}
        puedeCompletar={puedeCompletar}
        conCorreo={correoConfigurado()}
      />
    );
  }
  return (
    <Mensaje titulo="Estamos confirmando tu pago…">
      Tu pedido #{pedido.numero} todavía no aparece como pagado. Recarga esta página en unos
      minutos; si ya pagaste, no vuelvas a pagar.
      <Acciones />
    </Mensaje>
  );
}

// Diagnóstico cuando la página NO llegó a consultar ninguna orden. Sin datos
// personales ni valores de la URL: solo el motivo, los NOMBRES de los
// parámetros que trajo y la forma del parámetro "pedido".
function diagnosticarSinOrden(
  parametros: Record<string, string | string[] | undefined>,
  datos: { urlContradictoria: boolean; pedidoValido: string | undefined; pedidoExiste: boolean },
) {
  const motivo = datos.urlContradictoria
    ? "url_contradictoria"
    : !datos.pedidoValido
      ? "sin_pedido_valido_en_url"
      : !datos.pedidoExiste
        ? "pedido_no_existe"
        : "pedido_sin_orden_registrada";
  const crudo = parametros.pedido;
  const formaPedido =
    crudo === undefined
      ? "ausente"
      : typeof crudo !== "string"
        ? "repetido"
        : esUuid(crudo.toLowerCase())
          ? "uuid"
          : `no_uuid_largo_${crudo.length}_${
              /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(crudo)
                ? "con_uuid_dentro"
                : "sin_uuid_dentro"
            }`;
  const nombres = Object.keys(parametros)
    .filter((k) => /^[A-Za-z0-9_.-]{1,40}$/.test(k))
    .slice(0, 20)
    .join(",");
  registrarInfo("resultado/sin_orden", {
    motivo,
    pedido: datos.pedidoValido,
    forma_pedido: formaPedido,
    con_order_id: parametros.order_id === undefined ? "no" : "si",
    parametros: nombres || "ninguno",
  });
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
          <dd className="tabular-nums">{textoEnvio(pedido.envioCentavos)}</dd>
        </div>
        <div className="flex justify-between text-[17px] font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatoMXN(pedido.totalCentavos)}</dd>
        </div>
      </dl>
    </div>
  );
}
