// Carrito en el navegador (localStorage). SOLO guarda ids y cantidades.
//
// Se usa con useSyncExternalStore de React:
// - getSnapshot devuelve el MISMO objeto mientras el carrito no cambie
//   (React compara por referencia; un objeto nuevo en cada llamada causaría
//   renders infinitos).
// - getServerSnapshot devuelve el carrito vacío: en el servidor no existe el
//   localStorage, y así el HTML del servidor y el primer render coinciden.
//
// Si el navegador no deja usar localStorage (modo privado estricto,
// almacenamiento lleno o bloqueado), el carrito vive solo en memoria mientras
// la pestaña esté abierta, y la página lo avisa.
//
// Lo que se guarda aquí NO es confiable: cualquiera puede editarlo. El
// servidor lo vuelve a validar y calcula los precios (ver cotizar.ts).

import { useSyncExternalStore } from "react";
import { MAX_CANTIDAD_POR_PRODUCTO, type LineaCarrito } from "./reglas";
import { validarCarrito } from "./validar";

// Clave NEUTRAL (sin el nombre de la tienda): si la tienda cambia de nombre
// (src/config/marca.ts), los carritos siguen donde están.
export const CLAVE_CARRITO = "tienda.carrito.v1";
const CLAVE = CLAVE_CARRITO;
// Claves que llevaban nombres anteriores de la tienda (el actual y, antes, "Holo").
// La primera que exista se mueve UNA vez a la clave neutral y se borran
// todas, para que nadie pierda lo que tenía.
export const CLAVES_ANTERIORES = ["pokemart.carrito.v1", "holo.carrito.v1"] as const;

export type Carrito = readonly LineaCarrito[];
const VACIO: Carrito = Object.freeze([]);

// Último texto leído del localStorage y el carrito que le corresponde.
let ultimo: { crudo: string | null; carrito: Carrito } = { crudo: null, carrito: VACIO };
// Respaldo en memoria cuando el localStorage no funciona.
let enMemoria: Carrito | null = null;
const oyentes = new Set<() => void>();

function avisar() {
  for (const oyente of oyentes) oyente();
}

function leerCrudo(): string | null {
  try {
    return migrarCarrito(window.localStorage);
  } catch {
    return null;
  }
}

// Lee el carrito de la clave neutral; si no hay, lo mueve desde la primera
// clave anterior que exista. Exportada para probarla con un almacén falso.
export function migrarCarrito(almacen: Pick<Storage, "getItem" | "setItem" | "removeItem">): string | null {
  const actual = almacen.getItem(CLAVE);
  if (actual !== null) return actual;
  for (const clave of CLAVES_ANTERIORES) {
    const anterior = almacen.getItem(clave);
    if (anterior === null) continue;
    almacen.setItem(CLAVE, anterior);
    for (const c of CLAVES_ANTERIORES) almacen.removeItem(c);
    return anterior;
  }
  return null;
}

function interpretar(crudo: string | null): Carrito {
  if (!crudo) return VACIO;
  try {
    const datos: unknown = JSON.parse(crudo);
    const lineas =
      typeof datos === "object" && datos !== null && "lineas" in datos
        ? datos.lineas
        : undefined;
    const validado = validarCarrito(lineas);
    return validado && validado.lineas.length > 0 ? Object.freeze(validado.lineas) : VACIO;
  } catch {
    // Texto dañado o editado a mano: se ignora.
    return VACIO;
  }
}

export function getSnapshot(): Carrito {
  if (enMemoria) return enMemoria;
  const crudo = leerCrudo();
  // Mismo texto que la última vez: se devuelve el mismo objeto.
  if (crudo === ultimo.crudo) return ultimo.carrito;
  ultimo = { crudo, carrito: interpretar(crudo) };
  return ultimo.carrito;
}

export function getServerSnapshot(): Carrito {
  return VACIO;
}

function alCambiarOtraPestana(evento: StorageEvent) {
  // key === null: se borró todo el localStorage.
  if (evento.key === CLAVE || (CLAVES_ANTERIORES as readonly string[]).includes(evento.key ?? "") || evento.key === null) avisar();
}

export function subscribe(oyente: () => void): () => void {
  oyentes.add(oyente);
  if (oyentes.size === 1) window.addEventListener("storage", alCambiarOtraPestana);
  return () => {
    oyentes.delete(oyente);
    if (oyentes.size === 0) window.removeEventListener("storage", alCambiarOtraPestana);
  };
}

function guardar(lineas: LineaCarrito[]) {
  const limpias = validarCarrito(lineas)?.lineas ?? [];
  const carrito: Carrito = limpias.length > 0 ? Object.freeze(limpias) : VACIO;
  if (enMemoria) {
    enMemoria = carrito;
  } else {
    try {
      if (carrito.length === 0) window.localStorage.removeItem(CLAVE);
      else window.localStorage.setItem(CLAVE, JSON.stringify({ v: 1, lineas: carrito }));
    } catch {
      // No se pudo guardar: a partir de aquí el carrito vive en memoria.
      enMemoria = carrito;
    }
  }
  avisar();
}

// ── Acciones ────────────────────────────────────────────────────────────────

// Suma 1 pieza, sin pasar del tope que se indique (stock mostrado) ni del
// máximo por compra. Devuelve la cantidad que quedó en el carrito.
export function agregar(id: string, tope: number): number {
  const actual = getSnapshot();
  const limite = Math.min(tope, MAX_CANTIDAD_POR_PRODUCTO);
  const existente = actual.find((l) => l.id === id);
  const nueva = Math.min((existente?.cantidad ?? 0) + 1, limite);
  if (nueva < 1) return existente?.cantidad ?? 0;
  guardar(
    existente
      ? actual.map((l) => (l.id === id ? { id, cantidad: nueva } : l))
      : [...actual, { id, cantidad: nueva }],
  );
  return nueva;
}

export function cambiarCantidad(id: string, cantidad: number) {
  if (!Number.isInteger(cantidad)) return;
  if (cantidad < 1) return quitar(id);
  guardar(getSnapshot().map((l) => (l.id === id ? { id, cantidad } : l)));
}

export function quitar(id: string) {
  guardar(getSnapshot().filter((l) => l.id !== id));
}

// Reemplaza el carrito completo (por ejemplo, con el que corrigió el servidor).
export function reemplazar(lineas: LineaCarrito[]) {
  guardar(lineas);
}

// ── Hooks para componentes de cliente ──────────────────────────────────────

export function useCarrito(): Carrito {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

// false si el carrito solo vive en memoria (el localStorage no funcionó).
// Se comprueba también al cargar, intentando escribir y borrar una clave.
let comprobado = false;
function almacenDisponible(): boolean {
  if (!comprobado) {
    comprobado = true;
    try {
      const prueba = `${CLAVE}.prueba`;
      window.localStorage.setItem(prueba, "1");
      window.localStorage.removeItem(prueba);
    } catch {
      enMemoria ??= VACIO;
    }
  }
  return enMemoria === null;
}

export function useAlmacenDisponible(): boolean {
  return useSyncExternalStore(subscribe, almacenDisponible, () => true);
}

// Total de piezas (solo informativo, para el contador de la barra).
export function contarPiezas(carrito: Carrito): number {
  return carrito.reduce((suma, l) => suma + l.cantidad, 0);
}
