import "server-only";

// Procesa un pago de Mercado Pago a partir de SU ID. Lo usan el webhook y la
// página de resultado, con exactamente la misma verificación:
//
// 1. Consulta el pago en la API de Mercado Pago (nunca confía en lo que diga
//    el aviso ni la URL: ni estado, ni monto, ni pedido).
// 2. Localiza el pedido por el external_reference DEL PAGO CONSULTADO.
//    Si quien llama esperaba otro pedido (por ejemplo, el que dice la URL),
//    no se confirma nada.
// 3. confirmar_pago (en la base) revisa estado, moneda y monto contra el
//    pedido y es idempotente.

import { esUuid } from "@/lib/carrito/reglas";
import {
  confirmarPago,
  liberarPedidosVencidos,
  type ResultadoPago,
} from "@/lib/pedidos/pedidos";
import { registrarInfo } from "@/lib/registro";
import { obtenerPago, type PagoMp } from "./api";

export type ResultadoProceso =
  | { estado: "id_invalido" | "pago_no_encontrado" | "referencia_invalida"; pedidoId: null }
  | { estado: "no_coincide"; pedidoId: null }
  | { estado: ResultadoPago; pedidoId: string };

export type DependenciasPago = {
  obtenerPago: (id: string) => Promise<PagoMp | null>;
  confirmarPago: typeof confirmarPago;
  liberarPedidosVencidos: () => Promise<void>;
};

const reales: DependenciasPago = { obtenerPago, confirmarPago, liberarPedidosVencidos };

// Pesos con decimales -> centavos. null si el monto no es un número válido
// (entonces confirmar_pago lo trata como monto distinto).
export function aCentavos(monto: number | null): number | null {
  if (monto === null || !Number.isFinite(monto) || monto < 0) return null;
  const centavos = Math.round(monto * 100);
  return Number.isSafeInteger(centavos) ? centavos : null;
}

export async function procesarPago(
  pagoId: string,
  opciones: { pedidoEsperado?: string | null } = {},
  deps: DependenciasPago = reales,
): Promise<ResultadoProceso> {
  if (!/^\d{1,20}$/.test(pagoId)) return { estado: "id_invalido", pedidoId: null };

  // Lanza si la API falla: el webhook responde 500 y Mercado Pago reintenta.
  const pago = await deps.obtenerPago(pagoId);
  if (!pago) {
    registrarInfo("pagos", { pago: pagoId, resultado: "pago_no_encontrado" });
    return { estado: "pago_no_encontrado", pedidoId: null };
  }

  const referencia = pago.externalReference?.toLowerCase() ?? null;
  if (!referencia || !esUuid(referencia)) {
    registrarInfo("pagos", { pago: pagoId, resultado: "referencia_invalida" });
    return { estado: "referencia_invalida", pedidoId: null };
  }

  // Si quien llama trae un pedido esperado (texto), debe ser el mismo.
  const esperado = opciones.pedidoEsperado;
  if (typeof esperado === "string" && esperado.toLowerCase() !== referencia) {
    registrarInfo("pagos", { pago: pagoId, resultado: "no_coincide" });
    return { estado: "no_coincide", pedidoId: null };
  }

  const resultado = await deps.confirmarPago({
    pedidoId: referencia,
    pagoId,
    estadoMp: pago.status,
    montoCentavos: aCentavos(pago.transactionAmount),
    moneda: pago.currencyId,
  });
  registrarInfo("pagos", { pedido: referencia, pago: pagoId, resultado });

  // Liberación perezosa de otros pedidos vencidos (si falla, solo se registra).
  await deps.liberarPedidosVencidos();

  return { estado: resultado, pedidoId: referencia };
}
