// Validación a mano (sin librerías) de un carrito que llega de fuera:
// del localStorage o de una petición al servidor. Puede traer cualquier cosa.
//
// Solo se leen los campos `id` y `cantidad` de cada línea. Cualquier otro
// campo (por ejemplo, un `precio` inventado) se ignora por completo.

import {
  MAX_CANTIDAD_POR_PRODUCTO,
  MAX_LINEAS,
  esUuid,
  type LineaCarrito,
} from "./reglas";

// Tope de líneas que se llegan a revisar. Si alguien manda una lista enorme,
// se rechaza entera en lugar de recorrerla.
const MAX_LINEAS_REVISADAS = MAX_LINEAS * 4;

export type CarritoValidado = {
  lineas: LineaCarrito[];
  // Líneas descartadas por no tener el formato correcto.
  descartadas: number;
  // Ids cuya cantidad pasó del máximo por producto y se bajó a ese máximo.
  idsRecortados: Set<string>;
  // true si había más de MAX_LINEAS productos distintos y se quitaron los últimos.
  lineasRecortadas: boolean;
};

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

// Devuelve null si la entrada ni siquiera es una lista (o es demasiado larga).
export function validarCarrito(entrada: unknown): CarritoValidado | null {
  if (!Array.isArray(entrada) || entrada.length > MAX_LINEAS_REVISADAS) return null;

  // Se usa un Map para juntar ids repetidos y conservar el orden.
  const cantidades = new Map<string, number>();
  let descartadas = 0;

  for (const linea of entrada) {
    if (!esObjeto(linea)) {
      descartadas++;
      continue;
    }
    const id = Object.hasOwn(linea, "id") ? linea.id : undefined;
    const cantidad = Object.hasOwn(linea, "cantidad") ? linea.cantidad : undefined;
    if (
      !esUuid(id) ||
      typeof cantidad !== "number" ||
      !Number.isInteger(cantidad) ||
      cantidad < 1
    ) {
      descartadas++;
      continue;
    }
    // Minúsculas: "ABC..." y "abc..." son el mismo uuid.
    const clave = id.toLowerCase();
    cantidades.set(clave, (cantidades.get(clave) ?? 0) + cantidad);
  }

  const idsRecortados = new Set<string>();
  const lineas: LineaCarrito[] = [];
  for (const [id, cantidad] of cantidades) {
    if (lineas.length === MAX_LINEAS) break;
    if (cantidad > MAX_CANTIDAD_POR_PRODUCTO) idsRecortados.add(id);
    lineas.push({ id, cantidad: Math.min(cantidad, MAX_CANTIDAD_POR_PRODUCTO) });
  }

  return {
    lineas,
    descartadas,
    idsRecortados,
    lineasRecortadas: cantidades.size > MAX_LINEAS,
  };
}
