"use client";

import { BotonCompletarPago } from "./pedido-pendiente";

// "Completar pago" en /checkout/resultado, para quien NO terminó de pagar
// (por ejemplo, cerró la ventana de Mercado Pago o le rechazaron la tarjeta).
export function CompletarSiFalta({ pedidoId }: { pedidoId: string }) {
  return (
    <div className="mt-6 rounded-[18px] bg-surface p-4 text-[15px] text-text">
      <p>Si no terminaste de pagar, tus piezas siguen apartadas:</p>
      <div className="mt-3">
        <BotonCompletarPago pedidoId={pedidoId} />
      </div>
    </div>
  );
}
