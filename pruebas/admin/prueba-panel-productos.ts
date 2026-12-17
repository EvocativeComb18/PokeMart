// Pruebas locales del panel de productos: búsqueda, filtro y "Duplicar
// producto" (datos FALSOS, sin red ni base).
// Uso: node pruebas/correr.cjs pruebas/admin/prueba-panel-productos.ts

import { duplicarProductoCon, nombreCopia, slugCopia, type DependenciasDuplicar, type ProductoOrigen } from "@/lib/admin/duplicar-producto";
import type { ResultadoEscritura } from "@/lib/admin/guardar-producto";
import { condicionesAdmin, enlaceListaAdmin, leerFiltrosAdmin, POCAS_PIEZAS } from "@/lib/admin/lista-productos";
import { LIMITES_PRODUCTO, type DatosProducto } from "@/lib/admin/validar-producto";

let fallas = 0;
const ok = (c: boolean, n: string) => {
  console.log((c ? "OK    " : "FALLA ") + n);
  if (!c) fallas++;
};

const ADMIN = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "a@example.com" };
const PID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NUEVO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SLUG_VALIDO = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const ORIGEN: ProductoOrigen = {
  slug: "caja-elite-mega-evolution",
  tipo: "producto_sellado",
  nombre: "Caja de Entrenador Élite Mega Evolution",
  edicion: "Mega Evolution",
  rareza: null,
  estado: "Sellado",
  idioma: "Español",
  precio_centavos: 129900,
  cantidad: 4,
  descripcion: "Caja sellada.",
};

function fd(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

function deps(o: { admin?: typeof ADMIN | null; origen?: ProductoOrigen | null; ocupados?: number; insertar?: ResultadoEscritura } = {}) {
  const log: string[] = [];
  const insertados: DatosProducto[] = [];
  let ocupados = o.ocupados ?? 0;
  const d: DependenciasDuplicar = {
    verificarAdmin: async () => { log.push("admin"); return o.admin === undefined ? ADMIN : o.admin; },
    obtener: async (id) => { log.push(`leer:${id}`); return o.origen === undefined ? ORIGEN : o.origen; },
    insertar: async (datos) => {
      log.push(`insertar:${datos.slug}`);
      if (o.insertar) return o.insertar;
      if (ocupados > 0) { ocupados--; return { ok: false, motivo: "slug_repetido" }; }
      insertados.push(datos);
      return { ok: true, id: NUEVO };
    },
  };
  return { d, log, insertados };
}

async function main() {
  // ── Filtros de la lista ────────────────────────────────────────────────
  ok(JSON.stringify(leerFiltrosAdmin({})) === '{"estado":"todos"}', "sin parámetros: todos y sin búsqueda");
  ok(leerFiltrosAdmin({ estado: "pocas" }).estado === "pocas" && leerFiltrosAdmin({ estado: "borrador" }).estado === "borrador"
     && leerFiltrosAdmin({ estado: "publicado" }).estado === "publicado", "filtros Borrador, Publicado y Pocas piezas");
  ok(leerFiltrosAdmin({ estado: "'; drop table" }).estado === "todos" && leerFiltrosAdmin({ estado: ["pocas", "x"] }).estado === "pocas",
    "estado raro en la URL: se ignora (todos); repetido: el primero");
  ok(leerFiltrosAdmin({ q: "  Pikachu \u0000 *  151 " }).busqueda === "Pikachu 151", "búsqueda: sin caracteres de control ni *, espacios colapsados");
  ok((leerFiltrosAdmin({ q: "x".repeat(200) }).busqueda ?? "").length === 60, "búsqueda: máximo 60 caracteres");
  ok(leerFiltrosAdmin({ q: "   " }).busqueda === undefined, "búsqueda vacía: sin filtro");

  let c = condicionesAdmin({ estado: "pocas", busqueda: "Pokémon ÉLITE" });
  ok(JSON.stringify(c) === JSON.stringify([
    { metodo: "lte", columna: "cantidad", valor: POCAS_PIEZAS },
    { metodo: "ilike", columna: "nombre_busqueda", valor: "%pokemon elite%" },
  ]), `pocas piezas (≤ ${POCAS_PIEZAS}) y búsqueda sin acentos ni mayúsculas`);
  c = condicionesAdmin({ estado: "todos", busqueda: "100%_a\\b,c" });
  ok(c.length === 1 && c[0].valor === "%100\\%\\_a\\\\b\\,c%", "comodines de LIKE escapados: se busca literal");
  ok(JSON.stringify(condicionesAdmin({ estado: "borrador" })) === '[{"metodo":"eq","columna":"activa","valor":false}]'
     && JSON.stringify(condicionesAdmin({ estado: "publicado" })) === '[{"metodo":"eq","columna":"activa","valor":true}]'
     && condicionesAdmin({ estado: "todos" }).length === 0, "borrador y publicado por activa; todos sin condiciones");
  ok(enlaceListaAdmin({ estado: "pocas", busqueda: "caja élite" }) === "/admin/productos?estado=pocas&q=caja+%C3%A9lite"
     && enlaceListaAdmin({ estado: "todos" }) === "/admin/productos", "enlaces de filtro conservan la búsqueda");

  // ── Duplicar producto ──────────────────────────────────────────────────
  // 1. Sin admin: no lee ni escribe.
  let x = deps({ admin: null });
  let r = await duplicarProductoCon(x.d, fd({ id: PID }));
  ok(!r.ok && r.error === "No autorizado." && x.log.join() === "admin", "sin admin: No autorizado y no lee ni escribe nada");
  // 2. verificarAdmin lanza: igual.
  x = deps();
  x.d.verificarAdmin = async () => { throw new Error("red"); };
  r = await duplicarProductoCon(x.d, fd({ id: PID }));
  ok(!r.ok && r.error === "No autorizado." && x.log.length === 0, "verificarAdmin falla: No autorizado y nada más");
  // 3. id inválido.
  for (const id of ["", "pikachu-151", PID + "x", "../" + PID]) {
    x = deps();
    r = await duplicarProductoCon(x.d, fd({ id }));
    ok(!r.ok && !x.log.some((l) => l.startsWith("leer") || l.startsWith("insertar")), `id inválido ${JSON.stringify(id)}: no lee ni escribe`);
  }
  // 4. No existe.
  x = deps({ origen: null });
  r = await duplicarProductoCon(x.d, fd({ id: PID }));
  ok(!r.ok && r.error === "Ese producto ya no existe." && !x.log.some((l) => l.startsWith("insertar")), "producto inexistente: mensaje y sin escribir");
  // 5. Copia correcta: borrador, mismos datos, slug -copia, nombre (copia), sin fotos.
  x = deps();
  r = await duplicarProductoCon(x.d, fd({ id: PID.toUpperCase() }));
  const copia = x.insertados[0];
  ok(r.ok && r.id === NUEVO && x.log[1] === `leer:${PID}` && copia.activa === false
     && copia.slug === "caja-elite-mega-evolution-copia" && copia.nombre === `${ORIGEN.nombre} (copia)`
     && copia.precio_centavos === ORIGEN.precio_centavos && copia.cantidad === ORIGEN.cantidad
     && copia.tipo === ORIGEN.tipo && copia.edicion === ORIGEN.edicion && copia.idioma === ORIGEN.idioma
     && copia.descripcion === ORIGEN.descripcion && copia.rareza === null && !("fotos" in copia),
    "copia: BORRADOR, mismos datos, slug -copia, nombre (copia) y SIN fotos");
  // 6. Slug ocupado: -copia-2, -copia-3.
  x = deps({ ocupados: 2 });
  r = await duplicarProductoCon(x.d, fd({ id: PID }));
  ok(r.ok && x.insertados[0].slug === "caja-elite-mega-evolution-copia-3"
     && x.log.filter((l) => l.startsWith("insertar")).length === 3, "slug ocupado: prueba -copia-2 y -copia-3");
  // 7. Todos ocupados: mensaje claro, se detiene.
  x = deps({ ocupados: 99 });
  r = await duplicarProductoCon(x.d, fd({ id: PID }));
  ok(!r.ok && r.error.includes("slug libre") && x.log.filter((l) => l.startsWith("insertar")).length === 9, "9 slugs ocupados: se detiene con mensaje claro");
  // 8. La base (RLS) no deja: No autorizado, sin reintentos.
  x = deps({ insertar: { ok: false, motivo: "no_autorizado" } });
  r = await duplicarProductoCon(x.d, fd({ id: PID }));
  ok(!r.ok && r.error === "No autorizado." && x.log.filter((l) => l.startsWith("insertar")).length === 1, "RLS rechaza: No autorizado y no reintenta");
  // 9. Nombres y slugs largos siguen dentro de los límites y válidos.
  const largo = "a".repeat(LIMITES_PRODUCTO.nombre);
  ok(nombreCopia(largo).length === LIMITES_PRODUCTO.nombre && nombreCopia(largo).endsWith(" (copia)"), "nombre de 120: la copia sigue en 120 caracteres");
  const slugLargo = "a".repeat(60) + "-" + "b".repeat(59);
  ok([1, 2, 9].every((i) => slugCopia(slugLargo, i).length <= LIMITES_PRODUCTO.slug && SLUG_VALIDO.test(slugCopia(slugLargo, i))),
    "slug de 120: las copias siguen siendo slugs válidos de 120 o menos");
  ok(SLUG_VALIDO.test(slugCopia("a".repeat(113) + "-bbbbbb", 1)), "slug que se corta justo en un guion: sigue válido");

  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
