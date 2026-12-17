import "server-only";

// Cliente mínimo de la API de Orders de Mercado Pago (Checkout Pro vía
// Orders), con fetch y sin el SDK. Solo tres llamadas:
// - POST /v1/orders              (crear la orden y obtener su checkout_url)
// - GET  /v1/orders/{id}         (consultar la orden y su estado)
// - POST /v1/orders/{id}/cancel  (cancelar una orden que aún no se paga)
//
// El access token sale de MERCADOPAGO_ACCESS_TOKEN y solo viaja en el header
// Authorization hacia api.mercadopago.com. Nunca se registra.
// Los errores se registran solo con el código HTTP (la respuesta de Mercado
// Pago puede incluir datos del comprador).
//
// Formatos (documentación de Orders): los montos van como TEXTO con dos
// decimales o ninguno ("129.90"); los ids de orden tienen letras y números
// ("ORD01J49MMW3SSBK5PSV3DFR32959").

import { MARCA } from "@/config/marca";
import { EXCLUIR_PAGOS_DIFERIDOS } from "@/lib/pedidos/reglas";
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

// Enlace de pago (checkout_url) de Mercado Pago. MISMA regla que
// es_url_checkout_mp en 0005_checkout_url_y_correo.sql: solo https, el sitio
// termina exactamente en mercadopago.com o mercadopago.com.<país de Mercado
// Pago>, sin usuario ni puerto, y solo caracteres de URL. Si cambia una,
// cambiar la otra.
const URL_CHECKOUT_MP =
  /^https:\/\/([a-z0-9-]{1,63}\.)*mercadopago\.com(\.(ar|br|cl|co|mx|pe|uy|ve))?(\/[A-Za-z0-9._~:/?#!$&()*+,;=%-]*)?$/;

export function esUrlCheckoutMp(enlace: unknown): enlace is string {
  return typeof enlace === "string" && enlace.length <= 2048 && URL_CHECKOUT_MP.test(enlace);
}

// ── Vencimiento de la orden ─────────────────────────────────────────────
// La orden NUNCA debe vencer después que el pedido (cuando se libera el
// stock). Se calcula desde vence_en del pedido guardado: minutos completos
// que faltan, menos un margen por la diferencia de relojes y el tiempo de la
// petición. Si falta muy poco, no se crea la orden (null).
const MARGEN_VENCIMIENTO_MS = 60_000;
const MINIMO_MINUTOS_ORDEN = 5;

export function vencimientoOrden(venceEn: string, ahoraMs: number): string | null {
  const vence = Date.parse(venceEn);
  if (!Number.isFinite(vence)) return null;
  const minutos = Math.floor((vence - ahoraMs - MARGEN_VENCIMIENTO_MS) / 60_000);
  if (minutos < MINIMO_MINUTOS_ORDEN) return null;
  // Duración ISO 8601 (la orden vence ese tiempo después de crearse).
  return `PT${minutos}M`;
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

// Descripción de la orden que ve el comprador en Mercado Pago. El nombre de
// la tienda sale de src/config/marca.ts.
export function descripcionOrden(numero: number): string {
  return `${MARCA.nombre} · Pedido #${numero}`;
}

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
  // vence_en del pedido guardado (ISO). La orden vence antes que él.
  venceEn: string;
}): Promise<ResultadoCrearOrden> {
  // El total debe ser exactamente la suma de los items (regla de Orders).
  const suma = datos.items.reduce((s, i) => s + i.precioUnitarioCentavos * i.cantidad, 0);
  if (suma !== datos.totalCentavos) {
    registrarError("mercadopago/crear_orden/total_no_cuadra", undefined, { pedido: datos.pedidoId });
    return { ok: false, motivo: "error" };
  }

  const expiracion = vencimientoOrden(datos.venceEn, Date.now());
  if (!expiracion) {
    registrarError("mercadopago/crear_orden/sin_tiempo", undefined, { pedido: datos.pedidoId });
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
    description: descripcionOrden(datos.numero),
    // Obligatorio en Checkout Pro vía Orders. Solo el correo: ni nombre,
    // ni teléfono, ni dirección.
    payer: { email: datos.emailComprador },
    items: datos.items.map((i) => ({
      title: i.titulo.slice(0, 256),
      quantity: i.cantidad,
      unit_price: centavosATexto(i.precioUnitarioCentavos),
      external_code: i.codigo.slice(0, 30),
    })),
    // La orden vence ANTES que el pedido (cuando se libera el stock).
    expiration_time: expiracion,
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
    !esUrlCheckoutMp(checkoutUrl) ||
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

// ── Cancelar orden ──────────────────────────────────────────────────────
// Solo se pueden cancelar órdenes "created" o "action_required" (aún sin
// pagar). Respuestas:
// - cancelada : 200, Mercado Pago la canceló.
// - no_existe : 404.
// - conflicto : 409 (ya pagada, en proceso o ya cancelada). Quien llama debe
//               CONSULTAR la orden para saber qué pasó.
// - error     : red, tiempo agotado, 429, 5xx u otra respuesta. No se sabe
//               si se canceló: quien llama NO debe cancelar el pedido.
export type ResultadoCancelarOrden = "cancelada" | "no_existe" | "conflicto" | "error";

export async function cancelarOrden(ordenId: string, pedidoId: string): Promise<ResultadoCancelarOrden> {
  if (!ID_MP.test(ordenId)) return "error";
  let respuesta: Response;
  try {
    respuesta = await fetch(`${API}/v1/orders/${encodeURIComponent(ordenId)}/cancel`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token()}`,
        // Una llave por intento: cancelar ya es idempotente en Mercado Pago, y
        // una llave fija haría que un reintento recibiera la respuesta GUARDADA
        // del primer intento (por ejemplo un 409 de cuando el pago estaba en
        // proceso) y el pedido nunca se pudiera cancelar.
        "X-Idempotency-Key": `cancelar-${pedidoId}-${crypto.randomUUID()}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(LIMITE_MS),
    });
  } catch (error) {
    registrarError("mercadopago/cancelar_orden/red", error, { pedido: pedidoId, orden: ordenId });
    return "error";
  }
  // El cuerpo no se usa (puede traer datos del comprador).
  await respuesta.body?.cancel().catch(() => {});
  if (respuesta.status === 200) return "cancelada";
  if (respuesta.status === 404) return "no_existe";
  if (respuesta.status === 409) return "conflicto";
  registrarError("mercadopago/cancelar_orden", undefined, {
    http: respuesta.status,
    pedido: pedidoId,
    orden: ordenId,
  });
  return "error";
}
