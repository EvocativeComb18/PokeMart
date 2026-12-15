// Pruebas locales de la paginación del catálogo (fuente local, sin base).
// Uso: node pruebas/correr.cjs pruebas/catalogo/prueba-paginacion.ts
import { LIMITE_CATALOGO, leerPagina, leerFiltros } from "@/lib/catalogo/filtros";
import { local } from "@/lib/catalogo/local";

let fallas = 0;
const ok = (c: boolean, n: string) => { console.log((c ? "OK    " : "FALLA ") + n); if (!c) fallas++; };

async function main() {
  ok(leerPagina("3") === 3 && leerPagina(undefined) === 1, "pagina=3 → 3; sin pagina → 1");
  for (const v of ["0", "-1", "1.5", "abc", "99999", "501", "3e2"]) ok(leerPagina(v) === 1, `pagina="${v}" → 1`);
  ok(leerPagina("500") === 500, "pagina=500 (máximo) se acepta");
  const f = leerFiltros({ pagina: "2", orden: "precio-asc" }, { ediciones: [], rarezas: [] });
  ok(f.pagina === 2 && f.orden === "precio-asc", "leerFiltros conserva pagina y orden");
  const p1 = await local.listarProductos({ ...f, pagina: 1 });
  ok(p1.length <= LIMITE_CATALOGO + 1, `fuente local: máximo ${LIMITE_CATALOGO} + 1 por página (${p1.length})`);
  const p2 = await local.listarProductos({ ...f, pagina: 2 });
  ok(p1.slice(0, LIMITE_CATALOGO).every((a) => !p2.some((b) => b.id === a.id)), "la página 2 no repite productos de la página 1");
  console.log(fallas === 0 ? "TODAS OK" : `${fallas} FALLA(S)`);
  process.exit(fallas ? 1 : 0);
}
main();
