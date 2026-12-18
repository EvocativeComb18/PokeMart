import "server-only";

// Cotización del carrito: TODO se calcula aquí, en el servidor, con los
// precios y el stock que hay en la base de datos en este momento.
//
// - El navegador solo manda ids y cantidades; nada más se toma en cuenta.
// - Sin caché: cada cotización vuelve a leer los productos.
// - La cotización es informativa. El stock se verifica de forma atómica, y el
//   precio y el envío se recalculan y se guardan, al crear el pedido (paso de pagos).
// - Los errores se registran solo con su código; al navegador solo llega un
//   mensaje genérico.

import { obtenerProductosPorIds } from "@/lib/catalogo";
import { calcularEnvio } from "@/lib/envio";
import { leerEnvioGratisDesde, type LectorEnvioGratis } from "@/lib/envio-gratis";
import { registrarError } from "@/lib/registro";
import type { Producto, Tipo } from "@/types/producto";
import { MAX_CANTIDAD_POR_PRODUCTO, type LineaCarrito } from "./reglas";
import { validarCarrito } from "./validar";

// Solo lo que la pantalla del carrito necesita mostrar.
export type LineaCotizada = {
  id: string;
  slug: string;
  nombre: string;
  tipo: Tipo;
  edicion: string;
  foto: string | null;
  precioUnitarioCentavos: number;
  cantidad: number;
  subtotalCentavos: number;
  // Cuántas piezas se pueden pedir: el menor entre el stock y el máximo por compra.
  maxPermitido: number;
};

export type Cotizacion =
  | {
      ok: true;
      lineas: LineaCotizada[];
      // El carrito ya corregido, para que el navegador lo guarde así.
      carrito: LineaCarrito[];
      avisos: string[];
      subtotalCentavos: number;
      envioCentavos: number;
      totalCentavos: number;
      // Envío gratis (0014): monto configurado (null = no hay) y cuánto falta.
      envioGratis: boolean;
      envioGratisDesdeCentavos: number | null;
      faltanParaEnvioGratisCentavos: number | null;
    }
  | { ok: false; error: string };

const ERROR_GENERICO = "No pudimos actualizar tu carrito. Intenta de nuevo en un momento.";

function cotizacionVacia(avisos: string[]): Cotizacion {
  return {
    ok: true,
    lineas: [],
    carrito: [],
    avisos,
    subtotalCentavos: 0,
    envioCentavos: 0,
    totalCentavos: 0,
    envioGratis: false,
    envioGratisDesdeCentavos: null,
    faltanParaEnvioGratisCentavos: null,
  };
}

function piezas(n: number) {
  return n === 1 ? "1 pieza" : `${n} piezas`;
}

export async function cotizar(
  entrada: unknown,
  leerMonto: LectorEnvioGratis = leerEnvioGratisDesde,
): Promise<Cotizacion> {
  const validado = validarCarrito(entrada);
  if (!validado) {
    return cotizacionVacia(["Tu carrito tenía datos que no reconocimos y lo vaciamos."]);
  }

  const avisos: string[] = [];
  if (validado.descartadas > 0) {
    avisos.push("Quitamos de tu carrito datos que no reconocimos.");
  }
  if (validado.lineasRecortadas) {
    avisos.push("Tu carrito tenía demasiados productos distintos; quitamos los últimos.");
  }
  if (validado.lineas.length === 0) return cotizacionVacia(avisos);

  let productos: Producto[];
  try {
    productos = await obtenerProductosPorIds(validado.lineas.map((l) => l.id));
  } catch (error) {
    registrarError("carrito/cotizar/productos", error);
    return { ok: false, error: ERROR_GENERICO };
  }
  const porId = new Map(productos.map((p) => [p.id.toLowerCase(), p]));

  const lineas: LineaCotizada[] = [];
  for (const { id, cantidad: pedida } of validado.lineas) {
    const p = porId.get(id);
    if (!p) {
      avisos.push("Un producto de tu carrito ya no está disponible y lo quitamos.");
      continue;
    }
    if (p.cantidad <= 0) {
      avisos.push(`${p.nombre} se agotó y lo quitamos de tu carrito.`);
      continue;
    }

    // Un solo aviso por producto: primero el stock, luego el máximo por compra
    // (que validarCarrito() ya aplicó si la cantidad venía por encima).
    const maxPermitido = Math.min(p.cantidad, MAX_CANTIDAD_POR_PRODUCTO);
    const cantidad = Math.min(pedida, maxPermitido);
    if (pedida > p.cantidad) {
      avisos.push(`De ${p.nombre} solo hay ${piezas(p.cantidad)}; ajustamos tu cantidad.`);
    } else if (validado.idsRecortados.has(id)) {
      avisos.push(
        `El máximo por compra de ${p.nombre} es ${piezas(MAX_CANTIDAD_POR_PRODUCTO)}; ajustamos tu cantidad.`,
      );
    }

    lineas.push({
      id,
      slug: p.slug,
      nombre: p.nombre,
      tipo: p.tipo,
      edicion: p.edicion,
      foto: p.fotos[0] ?? null,
      precioUnitarioCentavos: p.precioCentavos,
      cantidad,
      subtotalCentavos: p.precioCentavos * cantidad,
      maxPermitido,
    });
  }

  const subtotalCentavos = lineas.reduce((suma, l) => suma + l.subtotalCentavos, 0);
  // Misma regla y mismo monto que crear_pedido (envio.ts y envio-gratis.ts).
  const gratisDesde = lineas.length > 0 ? await leerMonto().catch(() => null) : null;
  const envio = calcularEnvio(subtotalCentavos, lineas.length > 0, gratisDesde);
  const envioCentavos = envio.envioCentavos;
  const totalCentavos = subtotalCentavos + envioCentavos;

  // Defensa: los montos siempre deben ser enteros seguros.
  if (!Number.isSafeInteger(totalCentavos)) {
    registrarError("carrito/cotizar/total_fuera_de_rango");
    return { ok: false, error: ERROR_GENERICO };
  }

  return {
    ok: true,
    lineas,
    carrito: lineas.map(({ id, cantidad }) => ({ id, cantidad })),
    avisos,
    subtotalCentavos,
    envioCentavos,
    totalCentavos,
    envioGratis: envio.gratis,
    envioGratisDesdeCentavos: gratisDesde,
    faltanParaEnvioGratisCentavos: envio.faltanCentavos,
  };
}
