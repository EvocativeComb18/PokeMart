// Textos del panel para estados y motivos de revisión (sin datos personales).

export const ETIQUETA_ESTADO: Record<string, string> = {
  pendiente_pago: "Sin pagar",
  pagado: "Pagado",
  enviado: "Enviado",
  cancelado: "Cancelado",
};

export const ETIQUETA_EVENTO: Record<string, string> = {
  marcado_enviado: "Marcado como enviado",
  revision_resuelta: "Revisión resuelta",
  guia_corregida: "Guía corregida",
  pedido_cancelado: "Pedido cancelado por admin",
  // 0011 (sin aplicar todavía): por admin o por la depuración automática.
  datos_anonimizados: "Datos personales anonimizados",
};

// Qué hacer según el motivo (motivo_revision empieza con una de estas claves).
export function ayudaRevision(motivo: string | null): string {
  const clave = (motivo ?? "").split(":")[0];
  switch (clave) {
    case "monto_distinto":
      return "Mercado Pago aprobó un monto o moneda distintos al total del pedido. Revisa el cobro en Mercado Pago: si no corresponde, reembólsalo ahí. El pedido NO quedó pagado.";
    case "pagado_sin_stock":
      return "El cliente pagó cuando el pedido ya había vencido y las piezas se vendieron a otra persona. Reembolsa el pago en Mercado Pago y avisa al cliente.";
    case "pago_duplicado":
      return "Hubo un segundo cobro aprobado para un pedido ya pagado. Reembolsa el cobro repetido en Mercado Pago.";
    case "pago_revertido":
      return "El pago se reembolsó o tuvo un contracargo en Mercado Pago. Si aún no lo enviaste, NO lo envíes (el panel no lo permitirá). Si ya lo enviaste, contacta al cliente.";
    default:
      return "Revisa el pedido y el cobro en Mercado Pago antes de resolver.";
  }
}

const FORMATO = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Mexico_City",
});

export function fecha(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : FORMATO.format(d);
}
