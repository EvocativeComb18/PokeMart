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
   * Dominio público de PRODUCCIÓN, SIN https:// ni barra final (por ejemplo
   * "pokemart.com.mx"). null = [PENDIENTE].
   * NO decide ninguna URL: las URLs (Mercado Pago, metadataBase, robots,
   * sitemap, enlaces de los correos, 404 del proxy) salen SOLO de
   * NEXT_PUBLIC_SITE_URL, porque cada ambiente tiene la suya. El dominio solo
   * se usa en el build de PRODUCCIÓN (pruebas/prelanzamiento.ts) para
   * comprobar que NEXT_PUBLIC_SITE_URL sea exactamente https://<dominio>; si
   * no coincide, el build falla y lo dice. Lista de lugares: ver
   * docs/renombrar-tienda.md y PRODUCCION.md.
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
 * URL pública del sitio sin barra final, o null si NEXT_PUBLIC_SITE_URL falta
 * o no es válida. SOLO de NEXT_PUBLIC_SITE_URL (sin respaldo en
 * MARCA.dominio: así un ambiente mal configurado no se hace pasar por
 * producción en silencio).
 */
export function urlPublicaSitio(): string | null {
  const env = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s/]+$/.test(env) ? env : null;
}

/** Formato válido de MARCA.dominio (sin protocolo ni barra). */
export function dominioValido(dominio: string | null): dominio is string {
  return !!dominio && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(dominio);
}
