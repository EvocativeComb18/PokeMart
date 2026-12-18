// ═══════════════════════════════════════════════════════════════════════
// DATOS DEL NEGOCIO: ÚNICO lugar con los datos que debe dar Javi.
// ═══════════════════════════════════════════════════════════════════════
//
// Cómo llenarlo cuando Javi mande la información (unos 5 minutos):
//   cambia  pendiente("…")  por el dato real. Ejemplo:
//     correoContacto: "contacto@pokemart.com.mx",
//   pasa a
//     correoContacto: "hola@mitienda.mx",
//   Después corre:  node pruebas/correr.cjs pruebas/prelanzamiento.ts
//   y revisa /terminos, /privacidad, /envios-y-devoluciones y
//   /preguntas-frecuentes.
//
// Lo leen: /terminos, /privacidad, /envios-y-devoluciones,
// /preguntas-frecuentes, el pie de página y los correos.
// Mientras un dato siga pendiente, las páginas lo muestran resaltado como
// [PENDIENTE: …], los correos lo omiten, y el build de PRODUCCIÓN falla con
// la lista de lo que falta (pruebas/prelanzamiento.ts, se corre antes de
// `next build`).
//
// Sin "server-only": también lo usan componentes del navegador (pie).

export type Pendiente = { readonly pendiente: true; readonly descripcion: string };
export type Dato<T> = T | Pendiente;

export function pendiente(descripcion: string): Pendiente {
  return { pendiente: true, descripcion };
}

export function esPendiente<T>(dato: Dato<T>): dato is Pendiente {
  return typeof dato === "object" && dato !== null && (dato as Pendiente).pendiente === true;
}

/** El dato, o null si sigue pendiente (para correos y textos sin resaltar). */
export function valor<T>(dato: Dato<T>): T | null {
  return esPendiente(dato) ? null : dato;
}

export type Negocio = {
  /** Nombre completo de la persona o razón social que vende. */
  razonSocial: Dato<string>;
  /** RFC (solo si emite factura; si no factura, pon null). */
  rfc: Dato<string | null>;
  /** Domicilio para recibir notificaciones (obligatorio en el Aviso de privacidad y los Términos). */
  domicilioContacto: Dato<string>;
  /** Correo de contacto y para derechos ARCO. */
  correoContacto: Dato<string>;
  /** WhatsApp de atención: 10 dígitos, sin espacios (null si no habrá WhatsApp). */
  whatsapp: Dato<string | null>;
  /** Horario de atención, por ejemplo "lunes a viernes de 10:00 a 18:00 (hora del centro de México)". */
  horarioAtencion: Dato<string>;
  /** Días naturales, desde que recibe el paquete, para reportar un problema. */
  diasParaReportarProblema: Dato<number>;
  /** Casos en que se acepta una devolución (cada uno es una frase). */
  casosDevolucion: Dato<readonly string[]>;
  /** Condiciones de la devolución: estado del producto, quién paga el envío de regreso, cuándo se reembolsa. */
  condicionesDevolucion: Dato<string>;
  /** Tiempo para despachar después de confirmar el pago, por ejemplo "1 a 2 días hábiles". */
  tiempoDespacho: Dato<string>;
  /** Paqueterías con las que envía. */
  paqueterias: Dato<readonly string[]>;
  /** A dónde envía, por ejemplo "toda la República Mexicana". */
  cobertura: Dato<string>;
  /** ¿Emite factura (CFDI)? */
  daFactura: Dato<boolean>;
  /** ¿Los precios publicados incluyen IVA? */
  preciosIncluyenIva: Dato<boolean>;
  /**
   * Días que se conservan los datos personales de un pedido cerrado. Lo
   * decide un abogado. DEBE ser el mismo número que
   * public.ajustes_privacidad.plazo_conservacion_dias (migración 0011).
   */
  plazoConservacionDatosDias: Dato<number>;
};

export const NEGOCIO: Negocio = {
  razonSocial: "Javier Zorrilla Barroeta",
  // null por ahora: el RFC no se publica en el sitio (decisión 2026-12-18).
  rfc: null,
  domicilioContacto: pendiente("domicilio para recibir notificaciones"),
  correoContacto: "contacto@pokemart.com.mx",
  whatsapp: pendiente("WhatsApp de atención (10 dígitos) o null si no habrá"),
  horarioAtencion: pendiente("horario de atención"),
  diasParaReportarProblema: pendiente("días para reportar un problema con el pedido"),
  casosDevolucion: pendiente("en qué casos se acepta una devolución (dañado, distinto al descrito, no llegó…)"),
  condicionesDevolucion: pendiente(
    "estado en que debe regresar el producto, quién paga el envío de regreso y en cuánto tiempo se reembolsa",
  ),
  tiempoDespacho: pendiente("tiempo de despacho después de confirmar el pago"),
  paqueterias: pendiente("paqueterías con las que se envía"),
  cobertura: pendiente("cobertura de envío (por ejemplo, toda la República)"),
  daFactura: pendiente("si se emite factura (CFDI) y cómo pedirla"),
  preciosIncluyenIva: pendiente("si los precios incluyen IVA"),
  plazoConservacionDatosDias: pendiente("plazo de conservación de datos personales (lo decide un abogado)"),
};

export type CampoNegocio = keyof Negocio;

/** Lista de datos que siguen pendientes: [campo, descripción]. */
export function datosPendientes(n: Negocio = NEGOCIO): [CampoNegocio, string][] {
  return (Object.keys(n) as CampoNegocio[])
    .map((k) => [k, n[k]] as const)
    .filter(([, v]) => esPendiente(v))
    .map(([k, v]) => [k, (v as Pendiente).descripcion]);
}

/** WhatsApp como enlace wa.me (México, +52), o null. */
export function enlaceWhatsapp(numero: string | null): string | null {
  return numero && /^\d{10}$/.test(numero) ? `https://wa.me/52${numero}` : null;
}

/** "Sí" / "No" / null si pendiente. */
export function siNo(dato: Dato<boolean>): "Sí" | "No" | null {
  const v = valor(dato);
  return v === null ? null : v ? "Sí" : "No";
}
