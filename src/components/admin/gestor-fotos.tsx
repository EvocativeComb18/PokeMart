"use client";

// Fotos de un producto en el panel: subir una nueva y quitar las que hay.
// Todo lo decide el servidor (fotos-acciones.ts): tipo real por los primeros
// bytes, 5 MB, nombre uuid, admin. Aquí solo se elige el archivo.

import { useActionState } from "react";
import { quitarFoto, subirFoto, type EstadoFotos } from "@/app/admin/productos/fotos-acciones";
import { ProductoImagen } from "@/components/producto-imagen";
import type { Tipo } from "@/types/producto";

export function GestorFotos({
  id,
  actualizadoEn,
  fotos,
  nombre,
  slug,
  tipo,
  maximo,
}: {
  id: string;
  actualizadoEn: string;
  fotos: string[];
  nombre: string;
  slug: string;
  tipo: Tipo;
  maximo: number;
}) {
  const [estadoSubir, subir, subiendo] = useActionState<EstadoFotos, FormData>(subirFoto, {});
  return (
    <section aria-labelledby="titulo-fotos" className="mt-12 max-w-[640px]">
      <h2 id="titulo-fotos" className="text-[24px] font-semibold">
        Fotos ({fotos.length}/{maximo})
      </h2>
      <p className="mt-1 text-[15px] text-muted">
        JPG, PNG, WebP o AVIF de hasta 5 MB. La primera foto es la principal del catálogo.
      </p>

      {fotos.length > 0 && (
        <ul className="mt-4 grid grid-cols-3 gap-4 sm:grid-cols-4">
          {fotos.map((foto, i) => (
            <li key={foto}>
              <ProductoImagen nombre={`${nombre}, foto ${i + 1}`} slug={slug} tipo={tipo} fotos={[foto]} sizes="140px" />
              <QuitarFoto id={id} actualizadoEn={actualizadoEn} foto={foto} />
            </li>
          ))}
        </ul>
      )}

      {fotos.length < maximo && (
        <form action={subir} className="mt-6 space-y-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="actualizado_en" value={actualizadoEn} />
          <label htmlFor="foto" className="block text-[15px] text-[#c7c7cc]">
            Subir foto
          </label>
          <input
            id="foto"
            name="foto"
            type="file"
            required
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="block text-[15px]"
          />
          {estadoSubir.error && (
            <p role="alert" className="text-[13px] text-[#ff6961]">
              {estadoSubir.error}
            </p>
          )}
          <button
            type="submit"
            disabled={subiendo}
            className="rounded-full bg-accent px-5 py-2.5 text-[15px] font-medium text-white hover:bg-accent-press disabled:opacity-60"
          >
            {subiendo ? "Subiendo…" : "Subir foto"}
          </button>
        </form>
      )}
    </section>
  );
}

function QuitarFoto({ id, actualizadoEn, foto }: { id: string; actualizadoEn: string; foto: string }) {
  const [estado, quitar, quitando] = useActionState<EstadoFotos, FormData>(quitarFoto, {});
  return (
    <form action={quitar} className="mt-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="actualizado_en" value={actualizadoEn} />
      <input type="hidden" name="foto" value={foto} />
      <button type="submit" disabled={quitando} className="text-[13px] text-accent hover:underline disabled:opacity-60">
        {quitando ? "Quitando…" : "Quitar"}
      </button>
      {estado.error && (
        <p role="alert" className="mt-1 text-[12px] text-[#ff6961]">
          {estado.error}
        </p>
      )}
    </form>
  );
}
