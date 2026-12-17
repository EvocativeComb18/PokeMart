"use client";

// Fotos de un producto en el panel: subir una nueva y quitar las que hay.
// Todo lo decide el servidor: subir va al Route Handler solo para admin
// POST /admin/fotos/subir (tipo real por los primeros bytes, 4 MB, nombre
// uuid, admin, mismo origen); quitar es una Server Action
// (fotos-acciones.ts). Aquí solo se elige el archivo.

import { useActionState, useState, type FormEvent } from "react";
import { quitarFoto, type EstadoFotos } from "@/app/admin/productos/fotos-acciones";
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
  const [errorSubir, setErrorSubir] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  // Aviso inmediato si la foto pesa más de 4 MB (el servidor lo vuelve a revisar).
  const [muyGrande, setMuyGrande] = useState(false);

  async function subir(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorSubir(null);
    setSubiendo(true);
    try {
      const r = await fetch("/admin/fotos/subir", { method: "POST", body: new FormData(e.currentTarget) });
      const datos = (await r.json().catch(() => null)) as { ok?: boolean; destino?: string; error?: string } | null;
      if (r.ok && datos?.ok && typeof datos.destino === "string" && datos.destino.startsWith("/admin/productos/")) {
        // Recarga completa: el formulario recibe el updated_at nuevo.
        window.location.assign(datos.destino);
        return;
      }
      setErrorSubir(datos?.error ?? "No pudimos guardar la foto. Intenta de nuevo en un momento.");
    } catch {
      setErrorSubir("No pudimos conectar con la tienda. Revisa tu conexión e intenta de nuevo.");
    }
    setSubiendo(false);
  }
  return (
    <section aria-labelledby="titulo-fotos" className="mt-12 max-w-[640px]">
      <h2 id="titulo-fotos" className="text-[24px] font-semibold">
        Fotos ({fotos.length}/{maximo})
      </h2>
      <p className="mt-1 text-[15px] text-muted">
        JPG, PNG, WebP o AVIF de hasta 4 MB. La primera foto es la principal del catálogo.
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
        <form onSubmit={subir} className="mt-6 space-y-3">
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
            onChange={(e) => setMuyGrande((e.target.files?.[0]?.size ?? 0) > 4 * 1024 * 1024)}
          />
          {muyGrande && (
            <p role="alert" className="text-[13px] text-[#ff6961]">
              La foto pesa más de 4 MB. Reduce su tamaño antes de subirla.
            </p>
          )}
          {errorSubir && (
            <p role="alert" className="text-[13px] text-[#ff6961]">
              {errorSubir}
            </p>
          )}
          <button
            type="submit"
            disabled={subiendo || muyGrande}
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
      <button type="submit" disabled={quitando} className="inline-flex min-h-11 items-center text-[13px] text-accent hover:underline disabled:opacity-60">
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
