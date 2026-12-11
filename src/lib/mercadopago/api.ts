import "server-only";

// Cliente mínimo de la API de Orders de Mercado Pago (Checkout Pro vía
// Orders), con fetch y sin el SDK. Solo dos llamadas:
// - POST /v1/orders        (crear la orden y obtener su checkout_url)
// - GET  /v1/orders/{id}   (consultar la orden y su estado)
//
// El access token sale de MERCADOPAGO_ACCESS_TOKEN y solo viaja en el header
// Authorization hacia api.mercadopago.com. Nunca se registra.
// Los errores se registran solo con el código HTTP (la respuesta de Mercado
// Pago puede incluir datos del comprador).
//
// Formatos (documentación de Orders): los montos van como TEXTO con dos
// decimales o ninguno ("129.90"); los ids de orden tienen letras y números
// ("ORD01J49MMW3SSBK5PSV3DFR32959").

import { EXCLUIR_PAGOS_DIFERIDOS, VIGENCIA_PEDIDO_MINUTOS } from "@/lib/pedidos/reglas";
import { registrarError } from "@/lib/registro";

const API = "https://api.mercadopago.com";
const LIMITE_MS = 10_000;

// Id de orden (y de cobro) aceptado: letras, números, "-" y "_", hasta 64.
// Igual que los CHECK de 0004_confirmar_pago_reversos.sql.
export const ID_MP = /^[A-Za-z0-9_-]{1,64}$/;

function token(): string {
  const valor = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!valor) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN en .env.local");
  return valor;
}

// URL pública del sitio. Solo http(s).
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
    return url.protocol === "https:" && /(^|\.)mercadopago\.com(\.[a-z]{2})?$/.test(url.hostname);
  } catch {
    return false;
  }
}

// ── Montos: centavos <-> texto, sin pasar por números con decimales ─────
// 12990 -> "129.90"
export function centavosATexto(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0) throw new Error("Monto inválido");
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
}

// "129.90" -> 12990 ; "129" -> 12900 ; "129.9" -> 12990. null si no es válido.
export function textoACentavos(valor: unknown): number | null {
  const texto = typeof valor === "number" ? String(valor) : valor;
  if (typeof texto !== "string" || !/^\d{1,15}(\.\d{1,2})?$/.test(texto)) return null;
  const [enteros, decimales = ""] = texto.split(".");
  const centavos = Number(enteros) * 100 + Number(decimales.padEnd(2, "0"));
  return Number.isSafeInteger(centavos) ? centavos : null;
}

// ── Crear orden ─────────────────────────────────────────────────────────
export type ItemOrden = {
  codigo: string; // slug del producto (o "envio")
  titulo: string;
  cantidad: number;
  precioUnitarioCentavos: number;
};

export type ResultadoCrearOrden =
  | { ok: true; ordenId: string; checkoutUrl: string }
  // repetida: Mercado Pago respondió 409 (la llave de idempotencia ya se usó).
  | { ok: false; motivo: "repetida" | "error" };

export async function crearOrden(datos: {
  pedidoId: string;
  numero: number;
  items: ItemOrden[];
  totalCentavos: number;
  emailComprador: string;
}): Promise<ResultadoCrearOrden> {
  // El total debe ser exactamente la suma de los items (regla de Orders).
  const suma = datos.items.reduce((s, i) => s + i.precioUnitarioCentavos * i.cantidad, 0);
  if (suma !== datos.totalCentavos) {
    registrarError("mercadopago/crear_orden/total_no_cuadra", undefined, { pedido: datos.pedidoId });
    return { ok: false, motivo: "error" };
  }

  const sitio = urlDelSitio();
  // El pedido viaja en las URLs de regreso SOLO para saber qué pedido revisar:
  // la orden se toma de la base y su estado de la API (ver la página de resultado).
  const regreso = `${sitio.origin}/checkout/resultado?pedido=${datos.pedidoId}`;
  const online: Record<string, string> = {
    success_url: regreso,
    failure_url: regreso,
    pending_url: regreso,
  };
  // Regreso automático solo con una URL pública (https).
  if (sitio.protocol === "https:") online.auto_return = "approved";

  const cuerpo: Record<string, unknown> = {
    type: "online",
    processing_mode: "manual",
    total_amount: centavosATexto(datos.totalCentavos),
    // Con esto el webhook y la página de resultado encuentran el pedido.
    external_reference: datos.pedidoId,
    description: `PokeMart · Pedido #${datos.numero}`,
    // Obligatorio en Checkout Pro vía Orders. Solo el correo: ni nombre,
    // ni teléfono, ni dirección.
    payer: { email: datos.emailComprador },
    items: datos.items.map((i) => ({
      title: i.titulo.slice(0, 256),
      quantity: i.cantidad,
      unit_price: centavosATexto(i.precioUnitarioCentavos),
      external_code: i.codigo.slice(0, 30),
    })),
    // La orden vence a la misma hora que el pedido (cuando se libera el stock).
    expiration_time: `PT${VIGENCIA_PEDIDO_MINUTOS}M`,
    config: {
      online,
      ...(EXCLUIR_PAGOS_DIFERIDOS && {
        payment_method: { not_allowed_types: ["ticket", "atm"] },
      }),
    },
  };

  let respuesta: Response;
  try {
    respuesta = await fetch(`${API}/v1/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token()}`,
        "Content-Type": "application/json",
        // Obligatorio. Un reintento con el mismo pedido no crea otra orden.
        "X-Idempotency-Key": `pedido-${datos.pedidoId}`,
      },
      body: JSON.stringify(cuerpo),
      cache: "no-store",
      signal: AbortSignal.timeout(LIMITE_MS),
    });
  } catch (error) {
    registrarError("mercadopago/crear_orden/red", error, { pedido: datos.pedidoId });
    return { ok: false, motivo: "error" };
  }

  if (respuesta.status === 409) {
    registrarError("mercadopago/crear_orden", undefined, { http: 409, pedido: datos.pedidoId });
    return { ok: false, motivo: "repetida" };
  }
  if (!respuesta.ok) {
    registrarError("mercadopago/crear_orden", undefined, {
      http: respuesta.status,
      pedido: datos.pedidoId,
    });
    return { ok: false, motivo: "error" };
  }

  const d = (await respuesta.json().catch(() => null)) as Record<string, unknown> | null;
  const ordenId = d?.id;
  const checkoutUrl = d?.checkout_url;
  if (
    typeof ordenId !== "string" ||
    !ID_MP.test(ordenId) ||
    typeof checkoutUrl !== "string" ||
    !esDominioMercadoPago(checkoutUrl) ||
    d?.external_reference !== datos.pedidoId
  ) {
    registrarError("mercadopago/crear_orden/respuesta_inesperada", undefined, {
      pedido: datos.pedidoId,
    });
    return { ok: false, motivo: "error" };
  }
  return { ok: true, ordenId, checkoutUrl };
}

// ── Consultar orden ─────────────────────────────────────────────────────
export type OrdenMp = {
  id: string;
  status: string;
  statusDetail: string;
  // null si no viene o no es un monto válido.
  totalPagadoCentavos: number | null;
  moneda: string | null;
  externalReference: string | null;
};

function textoSeguro(valor: unknown): string {
  return typeof valor === "string" && /^[a-z_]{1,40}$/.test(valor) ? valor : "desconocido";
}

// null si Mercado Pago dice que la orden no existe (404).
// Lanza un error si la API falla, para que quien llama pueda reintentar.
export async function obtenerOrden(ordenId: string): Promise<OrdenMp | null> {
  if (!ID_MP.test(ordenId)) return null;

  const respuesta = await fetch(`${API}/v1/orders/${encodeURIComponent(ordenId)}`, {
    headers: { Authorization: `Bearer ${token()}` },
    cache: "no-store",
    signal: AbortSignal.timeout(LIMITE_MS),
  });

  if (respuesta.status === 404) return null;
  if (!respuesta.ok) {
    registrarError("mercadopago/obtener_orden", undefined, { http: respuesta.status, orden: ordenId });
    throw new Error("No se pudo consultar la orden en Mercado Pago.");
  }

  const d = (await respuesta.json().catch(() => null)) as Record<string, unknown> | null;
  if (d?.id !== ordenId) {
    registrarError("mercadopago/obtener_orden/respuesta_inesperada", undefined, { orden: ordenId });
    throw new Error("Respuesta inesperada de Mercado Pago.");
  }
  return {
    id: ordenId,
    status: textoSeguro(d.status),
    statusDetail: textoSeguro(d.status_detail),
    totalPagadoCentavos: textoACentavos(d.total_paid_amount),
    moneda: typeof d.currency === "string" && /^[A-Z]{3}$/.test(d.currency) ? d.currency : null,
    externalReference: typeof d.external_reference === "string" ? d.external_reference : null,
  };
}
