// Webhook de Mercado Pago: POST /api/mercadopago/webhook
// Toda la lógica (firma, consulta del pago, idempotencia) está en
// src/lib/mercadopago/webhook.ts.

import { manejarAviso } from "@/lib/mercadopago/webhook";

export async function POST(request: Request) {
  return manejarAviso(request);
}
