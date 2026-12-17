"use client";

// Botón "Duplicar producto": crea un BORRADOR con los mismos datos (sin
// fotos) y abre su página. Todo lo decide el servidor
// (duplicarProducto -> duplicarProductoCon: admin primero, uuid, RLS).

import { useActionState } from "react";
import { duplicarProducto, type EstadoDuplicar } from "@/app/admin/productos/acciones";

export function BotonDuplicar({ id }: { id: string }) {
  const [estado, duplicar, duplicando] = useActionState<EstadoDuplicar, FormData>(duplicarProducto, {});
  return (
    <form action={duplicar} className="mt-4">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={duplicando}
        className="min-h-11 rounded-full bg-white/10 px-5 py-2.5 text-[15px] font-medium text-white hover:bg-white/15 disabled:opacity-60"
      >
        {duplicando ? "Duplicando…" : "Duplicar producto"}
      </button>
      <p className="mt-1 text-[13px] text-muted">
        Crea un borrador con los mismos datos para cargar algo parecido más rápido. Las fotos no se
        copian.
      </p>
      {estado.error && (
        <p role="alert" className="mt-1 text-[13px] text-[#ff6961]">
          {estado.error}
        </p>
      )}
    </form>
  );
}
