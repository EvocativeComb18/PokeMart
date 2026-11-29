// Etiqueta "Disponible" / "Agotada" según la cantidad en inventario.
export function Disponibilidad({ cantidad }: { cantidad: number }) {
  return cantidad > 0 ? (
    <span className="inline-block rounded-full bg-[#30d158]/15 px-2.5 py-0.5 text-xs font-medium text-[#30d158]">
      Disponible
    </span>
  ) : (
    <span className="inline-block rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-muted">
      Agotada
    </span>
  );
}
