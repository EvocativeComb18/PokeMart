import "server-only";

// Cliente mínimo de la API de Mercado Pago, con fetch (sin el SDK).
// Solo dos llamadas:
// - POST /checkout/preferences  (crear el cobro de Checkout Pro)
// - GET  /v1/payments/{id}      (consultar un pago)
//
// El access token sale de MERCADOPAGO_ACCESS_TOKEN y solo viaja en el header
// Authorization hacia api.mercadopago.com. Nunca se registra.
// Los errores se registran solo con el código HTTP (la respuesta de Mercado
// Pago puede incluir datos del comprador).

import { registrarError } from "@/lib/registro";
import { EXCLUIR_PAGOS_DIFERIDOS } from "@/lib/pedidos/reglas";

const API = "https://api.mercadopago.com";
const LIMITE_MS = 10_000;

function token(): string {
  const valor = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!valor) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN en .env.local");
  return valor;
}

// URL pública del sitio, sin "/" al final. Solo http(s).
export function urlDelSitio(): URL {
  const texto = process.env.NEXT_PUBLIC_SITE_URL;
  let url: URL;
  try {
    url = new URL(texto ?? "");
  } catch {
    throw new Error("NEXT_PUBLIC_SITE_URL no es una URL válida");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("NEXT_PUBLIC_SITE_URL debe empezar con http:// o https://");
  }
  return url;
}

// El checkout de Mercado Pago siempre está en un dominio suyo.
function esDominioMercadoPago(enlace: string): boolean {
  try {
    const url = new URL(enlace);
    return (
      url.protocol === "https:" &&
      /(^|\.)mercadopago\.com(\.[a-z]{2})?$/.test(url.hostname)
    );
  } catch {
    return false;
  }
}

// ── Preferencias ────────────────────────────────────────────────────────
export type ItemPreferencia = {
  id: string; // slug del producto (o "envio")
  titulo: string;
  cantidad: number;
  precioUnitarioCentavos: number;
};

export async function crearPreferencia(datos: {
  pedidoId: string;
  numero: number;
  items: ItemPreferencia[];
  venceEn: Date;
}): Promise<{ id: string; initPoint: string }> {
  const sitio = urlDelSitio();
  const base = sitio.origin;
  const esPublico = sitio.protocol === "https:";
  const regreso = `${base}/checkout/resultado`;

  const cuerpo: Record<string, unknown> = {
    items: datos.items.map((i) => ({
      id: i.id.slice(0, 120),
      title: i.titulo.slice(0, 250),
      quantity: i.cantidad,
      currency_id: "MXN",
      // Mercado Pago recibe pesos con decimales; centavos / 100 es exacto con 2 decimales.
      unit_price: i.precioUnitarioCentavos / 100,
    })),
    // Con esto el webhook y la página de resultado encuentran el pedido.
    external_reference: datos.pedidoId,
    back_urls: { success: regreso, pending: regreso, failure: regreso },
    // Vence a la misma hora que el pedido (cuando se libera el stock).
    expires: true,
    expiration_date_from: new Date().toISOString(),
    expiration_date_to: datos.venceEn.toISOString(),
    metadata: { pedido_numero: datos.numero },
  };

  // Mercado Pago solo acepta avisos y regreso automático a URLs públicas
  // (https). En local (http://localhost) se omiten: ahí el pago se confirma
  // desde la página de resultado.
  if (esPublico) {
    cuerpo.auto_return = "approved";
    cuerpo.notification_url = `${base}/api/mercadopago/webhook`;
  }

  if (EXCLUIR_PAGOS_DIFERIDOS) {
    cuerpo.payment_methods = {
      excluded_payment_types: [{ id: "ticket" }, { id: "atm" }],
    };
  }

  const respuesta = await fetch(`${API}/checkout/preferences`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(cuerpo),
    cache: "no-store",
    signal: AbortSignal.timeout(LIMITE_MS),
  });

  if (!respuesta.ok) {
    registrarError("mercadopago/crear_preferencia", undefined, {
      http: respuesta.status,
      pedido: datos.pedidoId,
    });
    throw new Error("Mercado Pago no creó la preferencia.");
  }

  const datosMp: unknown = await respuesta.json();
  const id = (datosMp as { id?: unknown })?.id;
  const initPoint = (datosMp as { init_point?: unknown })?.init_point;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    id.length > 100 ||
    typeof initPoint !== "string" ||
    !esDominioMercadoPago(initPoint)
  ) {
    registrarError("mercadopago/crear_preferencia/respuesta_inesperada", undefined, {
      pedido: datos.pedidoId,
    });
    throw new Error("Respuesta inesperada de Mercado Pago.");
  }
  return { id, initPoint };
}

// ── Pagos ───────────────────────────────────────────────────────────────
export type PagoMp = {
  id: string;
  status: string;
  currencyId: string | null;
  transactionAmount: number | null;
  externalReference: string | null;
};

// null si Mercado Pago dice que el pago no existe (404).
// Lanza un error si la API falla, para que quien llama pueda reintentar.
export async function obtenerPago(pagoId: string): Promise<PagoMp | null> {
  if (!/^\d{1,20}$/.test(pagoId)) return null;

  const respuesta = await fetch(`${API}/v1/payments/${pagoId}`, {
    headers: { Authorization: `Bearer ${token()}` },
    cache: "no-store",
    signal: AbortSignal.timeout(LIMITE_MS),
  });

  if (respuesta.status === 404) return null;
  if (!respuesta.ok) {
    registrarError("mercadopago/obtener_pago", undefined, { http: respuesta.status, pago: pagoId });
    throw new Error("No se pudo consultar el pago en Mercado Pago.");
  }

  const d = (await respuesta.json()) as Record<string, unknown> | null;
  const id = d?.id;
  const status = d?.status;
  if ((typeof id !== "number" && typeof id !== "string") || String(id) !== pagoId) {
    registrarError("mercadopago/obtener_pago/respuesta_inesperada", undefined, { pago: pagoId });
    throw new Error("Respuesta inesperada de Mercado Pago.");
  }
  return {
    id: String(id),
    status: typeof status === "string" && /^[a-z_]{1,40}$/.test(status) ? status : "desconocido",
    currencyId: typeof d?.currency_id === "string" ? d.currency_id : null,
    transactionAmount:
      typeof d?.transaction_amount === "number" ? d.transaction_amount : null,
    externalReference:
      typeof d?.external_reference === "string" ? d.external_reference : null,
  };
}
