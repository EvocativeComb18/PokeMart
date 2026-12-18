import { formatoMXN } from "@/lib/dinero";

// Línea "Envío" del resumen (carrito y checkout). Los datos vienen de la
// cotización del servidor (cotizar.ts), que aplica la MISMA regla y el MISMO
// monto que crear_pedido. Es informativa: el pedido se calcula en la base.
export function LineaEnvio({
  envioCentavos,
  envioGratis,
  faltanParaEnvioGratisCentavos,
}: {
  envioCentavos: number;
  envioGratis: boolean;
  faltanParaEnvioGratisCentavos: number | null;
}) {
  return (
    <>
      <div className="flex justify-between">
        <dt className="text-[#c7c7cc]">Envío</dt>
        <dd className="tabular-nums">{envioGratis ? "Gratis" : formatoMXN(envioCentavos)}</dd>
      </div>
      {faltanParaEnvioGratisCentavos !== null && faltanParaEnvioGratisCentavos > 0 && (
        <p className="text-[13px] text-accent">
          Te faltan {formatoMXN(faltanParaEnvioGratisCentavos)} para envío gratis.
        </p>
      )}
    </>
  );
}
