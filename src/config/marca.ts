// ═══════════════════════════════════════════════════════════════════════
// MARCA DE LA TIENDA: ÚNICO lugar con el nombre, el dominio y el texto de
// "tienda independiente". Para cambiar de nombre, sigue
// docs/renombrar-tienda.md (cambiar este archivo es el paso principal).
// ═══════════════════════════════════════════════════════════════════════
//
// Lo usan: la barra y el pie, la metadata y Open Graph de todas las páginas
// (plantilla de título en src/app/layout.tsx), los correos, la descripción
// de la orden de Mercado Pago, las páginas legales e informativas, el nombre
// accesible del emblema y robots/sitemap (dominio).
//
// No uses estos valores para nombres técnicos (claves del navegador,
// cookies, buckets): esos son neutrales a propósito para que un cambio de
// nombre no borre carritos ni pedidos pendientes.
//
// Sin "server-only": también lo usan componentes del navegador.

export type Marca = {
  /** Nombre visible de la tienda. */
  nombre: string;
  /** Frase corta que acompaña al nombre en el título de la página de inicio. */
  lema: string;
  /** Descripción para buscadores y para compartir en redes. */
  descripcion: string;
  /**
   * Dominio público SIN https:// ni barra final (por ejemplo "mitienda.mx").
   * null = [PENDIENTE]: todavía no hay dominio. La URL real del sitio sale
   * de NEXT_PUBLIC_SITE_URL (cada ambiente tiene la suya); el dominio se usa
   * como respaldo en producción y en los textos.
   */
  dominio: string | null;
};

export const MARCA: Marca = {
  nombre: "PokeMart",
  lema: "Cartas y productos Pokémon",
  descripcion:
    "Cartas sueltas y productos sellados de Pokémon con su estado de conservación. Envío a todo México. Tienda independiente.",
  dominio: null, // [PENDIENTE] dominio definitivo (lo da Javi)
};

/** "PokeMart es una tienda independiente; no está afiliada ni respaldada por …" (correos y textos). */
export function textoIndependiente(): string {
  return `${MARCA.nombre} es una tienda independiente; no está afiliada ni respaldada por The Pokémon Company ni Nintendo.`;
}

/** Versión larga para las páginas legales. */
export function textoIndependienteLegal(): string {
  return `${MARCA.nombre} es una tienda independiente. No está afiliada, patrocinada ni respaldada por The Pokémon Company, Nintendo, Creatures Inc. ni GAME FREAK inc. Pokémon y los nombres relacionados son marcas de sus respectivos dueños y se usan solo para describir los productos que vendemos.`;
}

/** Título de la pestaña: "Catálogo | PokeMart". */
export function tituloPagina(seccion: string): string {
  return `${seccion} | ${MARCA.nombre}`;
}

/**
 * URL pública del sitio sin barra final, o null si no hay ninguna válida.
 * 1. NEXT_PUBLIC_SITE_URL (cada ambiente: local, vista previa, producción).
 * 2. Si falta: https://<dominio> de la marca.
 */
export function urlPublicaSitio(): string | null {
  const env = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^\s/]+$/.test(env)) return env;
  if (MARCA.dominio && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(MARCA.dominio)) return `https://${MARCA.dominio}`;
  return null;
}
