"use server";

// Server Action del checkout: valida, crea el pedido (descontando stock de
// forma atómica en la base), crea la orden de Mercado Pago (Checkout Pro vía
// Orders) y redirige a su checkout_url.
//
// ⚠️ Cualquiera puede llamarla con un POST armado a mano. Por eso:
// - El precio, el envío y el total NUNCA salen del navegador: crear_pedido
//   los toma de la base y la orden se arma con el pedido ya guardado.
// - La entrada se valida a mano y la base la vuelve a revisar.
// - Límite en la base: 2 pedidos sin pagar por correo y por teléfono. El
//   mensaje solo da los minutos exactos si la cookie de ESTE navegador
//   apunta a uno de esos pedidos (si no, no revela nada de pedidos ajenos).
// - Límite por IP (src/lib/limite-ip.ts, cubeta crear_pedido): en producción
//   falla CERRADO si el límite no se puede revisar.
// - Los errores se registran solo con su código y el id del pedido.

import { redirect } from "next/navigation";
import { crearOrden, type ItemOrden } from "@/lib/mercadopago/api";
import { guardarCookiePedido, leerCookiePedido } from "@/lib/pedidos/cookie";
import {
  cancelarPedidoPendiente,
  crearPedido,
  liberarPedidosVencidos,
  obtenerPedidoPendienteDeContacto,
  obtenerPedidoPublico,
  registrarOrden,
} from "@/lib/pedidos/pedidos";
import { VIGENCIA_PEDIDO_MINUTOS } from "@/lib/pedidos/reglas";
import {
  CAMPOS,
  validarCheckout,
  type Campo,
  type DatosContacto,
} from "@/lib/pedidos/validar-checkout";
import { limitar, mensajeLimite as mensajeLimiteIp } from "@/lib/limite-ip";
import { registrarError } from "@/lib/registro";

export type EstadoCheckout = {
  // Sube en cada respuesta: el formulario se vuelve a montar con los valores.
  intento: number;
  error?: string;
  errores?: Partial<Record<Campo | "terminos" | "carrito", string>>;
  valores?: Partial<DatosContacto>;
  // Mostrar el enlace "Revisar carrito" junto al error.
  revisarCarrito?: boolean;
  // Pedido pendiente de este navegador (para "Completar pago" junto al error).
  pendiente?: { pedidoId: string; numero: number };
};

const MENSAJES = {
  sin_stock:
    "Uno de los productos de tu carrito ya no tiene piezas suficientes. Revisa tu carrito.",
  limite_pendientes: `Ya hay pedidos sin pagar con este correo o teléfono. Intenta de nuevo en máximo ${VIGENCIA_PEDIDO_MINUTOS} minutos.`,
  datos_invalidos: "Revisa tus datos e intenta de nuevo.",
  error: "No pudimos crear tu pedido. Intenta de nuevo en un momento.",
  mercadopago:
    "No pudimos conectar con Mercado Pago. No se te cobró nada; intenta de nuevo en un momento.",
} as const;

export async function crearPedidoYPagar(
  anterior: EstadoCheckout,
  formData: FormData,
): Promise<EstadoCheckout> {
  const intento = (Number.isInteger(anterior?.intento) ? anterior.intento : 0) + 1;

  // Solo se leen los campos conocidos; cualquier otro (precio, total...) se ignora.
  const entrada: Record<string, unknown> = {};
  for (const campo of [...CAMPOS, "acepta_terminos", "carrito"]) {
    const valor = formData.get(campo);
    entrada[campo] = typeof valor === "string" ? valor : undefined;
  }

  const validado = validarCheckout(entrada);
  if (!validado.ok) {
    return {
      intento,
      error: validado.errores.carrito ?? "Revisa los datos marcados.",
      errores: validado.errores,
      valores: validado.valores,
      revisarCarrito: Boolean(validado.errores.carrito),
    };
  }
  const valores = validado.contacto;

  // Límite por IP ANTES de crear el pedido (aparta stock).
  const limite = await limitar("crear_pedido");
  if (!limite.permitido) return { intento, error: mensajeLimiteIp(limite), valores };

  let destino: string;
  try {
    await liberarPedidosVencidos();

    const creado = await crearPedido(validado.lineas, validado.contacto);
    if (!creado.ok && creado.motivo === "limite_pendientes") {
      return { intento, ...(await mensajeLimite(validado.contacto)), valores };
    }
    if (!creado.ok) {
      return {
        intento,
        error: MENSAJES[creado.motivo],
        valores,
        revisarCarrito: creado.motivo === "sin_stock",
      };
    }
    const pedidoId = creado.pedidoId;

    // Desde aquí el pedido ya apartó stock: si algo falla, se cancela y se
    // devuelve el stock antes de responder.
    try {
      const pedido = await obtenerPedidoPublico(pedidoId);
      if (!pedido) throw new Error("pedido_no_encontrado");

      // La orden se arma con el pedido GUARDADO (precios congelados).
      const items: ItemOrden[] = pedido.items.map((i) => ({
        codigo: i.slug,
        titulo: i.nombre,
        cantidad: i.cantidad,
        precioUnitarioCentavos: i.precioUnitarioCentavos,
      }));
      if (pedido.envioCentavos > 0) {
        items.push({
          codigo: "envio",
          titulo: "Envío",
          cantidad: 1,
          precioUnitarioCentavos: pedido.envioCentavos,
        });
      }

      const orden = await crearOrden({
        pedidoId,
        numero: pedido.numero,
        items,
        totalCentavos: pedido.totalCentavos,
        // Obligatorio en Orders. Es el correo que la persona escribió.
        emailComprador: validado.contacto.email,
        // La orden vence antes que el pedido (se calcula desde vence_en).
        venceEn: pedido.venceEn,
      });
      // 409 (llave de idempotencia repetida) u otro error: error controlado.
      // Se cancela el pedido y se devuelve el stock; no queda nada apartado.
      if (!orden.ok) throw new Error(`orden_${orden.motivo}`);
      if (!(await registrarOrden(pedidoId, orden.ordenId, orden.checkoutUrl))) {
        throw new Error("orden_no_registrada");
      }
      destino = orden.checkoutUrl;
      // Este navegador recuerda el pedido (aviso, Completar pago, Cancelar).
      await guardarCookiePedido(pedidoId);
    } catch (error) {
      registrarError("checkout/orden", error, { pedido: pedidoId });
      await cancelarPedidoPendiente(pedidoId);
      return { intento, error: MENSAJES.mercadopago, valores };
    }
  } catch (error) {
    registrarError("checkout", error);
    return { intento, error: MENSAJES.error, valores };
  }

  // Fuera del try: redirect() funciona lanzando una señal especial.
  redirect(destino);
}

// Mensaje de limite_pendientes. Minutos exactos y "Completar pago" SOLO si la
// cookie de este navegador apunta a un pedido pendiente del mismo correo o
// teléfono; si no, el mensaje general (igual para todos).
async function mensajeLimite(
  contacto: DatosContacto,
): Promise<Pick<EstadoCheckout, "error" | "pendiente">> {
  try {
    const pedidoId = await leerCookiePedido();
    const propio = pedidoId
      ? await obtenerPedidoPendienteDeContacto(pedidoId, contacto, Date.now())
      : null;
    if (propio?.situacion === "pagable") {
      return {
        error: `Ya tienes un pedido sin pagar (#${propio.numero}). Vence en ${propio.minutos} ${
          propio.minutos === 1 ? "minuto" : "minutos"
        }. Págalo o espera a que venza.`,
        pendiente: { pedidoId: propio.id, numero: propio.numero },
      };
    }
    if (propio?.situacion === "en_proceso") {
      return {
        error: `El pago de tu pedido #${propio.numero} está en proceso. No vuelvas a pagar: revisa su estado en tu carrito.`,
      };
    }
    if (propio?.situacion === "rechazado") {
      return {
        error: `El pago de tu pedido #${propio.numero} no se completó. Cancélalo desde tu carrito ("Cancelar y volver a intentar") y vuelve a pagar.`,
      };
    }
  } catch (error) {
    registrarError("checkout/limite", error);
  }
  return { error: MENSAJES.limite_pendientes };
}
