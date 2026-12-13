// Reglas de pedidos que comparten el navegador (formulario) y el servidor.
// Deben coincidir con los CHECK y constantes de supabase/migrations/0003_pedidos.sql.

// Minutos que un pedido aparta las piezas mientras se paga. La orden de
// Mercado Pago vence un poco ANTES: se calcula desde vence_en del pedido
// (vencimientoOrden en src/lib/mercadopago/api.ts).
export const VIGENCIA_PEDIDO_MINUTOS = 30; // VIGENCIA PROVISIONAL, CONFIRMAR CON JAVI

// Excluir pagos en efectivo (OXXO, etc.) y transferencias en cajero: se
// aprueban horas o días después, cuando el pedido ya venció.
export const EXCLUIR_PAGOS_DIFERIDOS = true; // DECISIÓN PROVISIONAL, CONFIRMAR CON JAVI

export const ESTADOS_REPUBLICA = [
  "Aguascalientes", "Baja California", "Baja California Sur", "Campeche",
  "Chiapas", "Chihuahua", "Ciudad de México", "Coahuila", "Colima", "Durango",
  "Estado de México", "Guanajuato", "Guerrero", "Hidalgo", "Jalisco",
  "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla",
  "Querétaro", "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora",
  "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz", "Yucatán", "Zacatecas",
] as const;

// Largos permitidos (mínimo, máximo), iguales a los CHECK de la tabla.
export const LARGOS = {
  nombre: [2, 120],
  email: [3, 254],
  calle_numero: [3, 150],
  colonia: [2, 120],
  ciudad: [2, 120],
  referencias: [0, 300],
} as const;

export type EstadoPedido = "pendiente_pago" | "pagado" | "cancelado" | "enviado";
