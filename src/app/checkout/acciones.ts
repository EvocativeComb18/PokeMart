"use server";

// Server Action del checkout: valida, crea el pedido (descontando stock de
// forma atómica en la base), crea la preferencia de Mercado Pago y redirige
// al checkout de Mercado Pago.
//
// ⚠️ Cualquiera puede llamarla con un POST armado a mano. Por eso:
// - El precio, el envío y el total NUNCA salen del navegador: crear_pedido
//   los toma de la base y la preferencia se arma con el pedido ya guardado.
// - La entrada se valida a mano y la base la vuelve a revisar.
// - Límite en la base: 2 pedidos sin pagar por correo y por teléfono.
// - Pendiente antes de lanzar: límite de peticiones por IP (ver CLAUDE.md).
// - Los errores se registran solo con su código y el id del pedido.

import { redirect } from "next/navigation";
import { crearPreferencia, type ItemPreferencia } from "@/lib/mercadopago/api";
import {
  cancelarPedidoPendiente,
  crearPedido,
  liberarPedidosVencidos,
  obtenerPedidoPublico,
  registrarPreferencia,
} from "@/lib/pedidos/pedidos";
import {
  CAMPOS,
  validarCheckout,
  type Campo,
  type DatosContacto,
} from "@/lib/pedidos/validar-checkout";
import { registrarError } from "@/lib/registro";

export type EstadoCheckout = {
  // Sube en cada respuesta: el formulario se vuelve a montar con los valores.
  intento: number;
  error?: string;
  errores?: Partial<Record<Campo | "terminos" | "carrito", string>>;
  valores?: Partial<DatosContacto>;
  // Mostrar el enlace "Revisar carrito" junto al error.
  revisarCarrito?: boolean;
};

const MENSAJES = {
  sin_stock:
    "Uno de los productos de tu carrito ya no tiene piezas suficientes. Revisa tu carrito.",
  limite_pendientes: "Ya tienes pedidos sin pagar. Págalos o espera unos minutos.",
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

  let destino: string;
  try {
    await liberarPedidosVencidos();

    const creado = await crearPedido(validado.lineas, validado.contacto);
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

      // La preferencia se arma con el pedido GUARDADO (precios congelados).
      const items: ItemPreferencia[] = pedido.items.map((i) => ({
        id: i.slug,
        titulo: i.nombre,
        cantidad: i.cantidad,
        precioUnitarioCentavos: i.precioUnitarioCentavos,
      }));
      if (pedido.envioCentavos > 0) {
        items.push({
          id: "envio",
          titulo: "Envío",
          cantidad: 1,
          precioUnitarioCentavos: pedido.envioCentavos,
        });
      }

      const preferencia = await crearPreferencia({
        pedidoId,
        numero: pedido.numero,
        items,
        venceEn: new Date(pedido.venceEn),
      });
      if (!(await registrarPreferencia(pedidoId, preferencia.id))) {
        throw new Error("preferencia_no_registrada");
      }
      destino = preferencia.initPoint;
    } catch (error) {
      registrarError("checkout/preferencia", error, { pedido: pedidoId });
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
