"use client";

// Formulario de producto del panel. Todo se valida en el SERVIDOR
// (guardarProducto); aquí solo se ayuda a llenar (mostrar u ocultar rareza y
// estado según el tipo). React escapa todo el texto.

import Link from "next/link";
import { useActionState, useState } from "react";
import { guardarProducto } from "@/app/admin/productos/acciones";
import type { EstadoFormularioProducto } from "@/lib/admin/guardar-producto";
import { LIMITES_PRODUCTO, type CampoProducto, type ValoresProducto } from "@/lib/admin/validar-producto";
import { ESTADOS, IDIOMAS, TIPOS } from "@/types/producto";

const ENTRADA =
  "mt-1 block w-full rounded-[12px] border bg-surface-2 px-4 py-3 text-[17px] text-text placeholder:text-muted";

export function FormularioProducto({
  id,
  actualizadoEn,
  iniciales,
  publicadoAntes,
}: {
  // Sin id: producto nuevo.
  id?: string;
  actualizadoEn?: string;
  iniciales: ValoresProducto;
  // Para advertir al cambiar el slug de un producto publicado.
  publicadoAntes?: boolean;
}) {
  const [estado, enviar, enviando] = useActionState<EstadoFormularioProducto, FormData>(guardarProducto, {
    intento: 0,
  });
  const valores = estado.valores ?? iniciales;
  const errores = estado.errores ?? {};
  // key: el formulario se vuelve a montar con lo que respondió el servidor.
  return <Campos key={estado.intento} {...{ id, actualizadoEn, valores, errores, enviar, enviando, publicadoAntes, error: estado.error }} />;
}

function Campos({
  id,
  actualizadoEn,
  valores,
  errores,
  enviar,
  enviando,
  publicadoAntes,
  error,
}: {
  id?: string;
  actualizadoEn?: string;
  valores: ValoresProducto;
  errores: Partial<Record<CampoProducto, string>>;
  enviar: (formData: FormData) => void;
  enviando: boolean;
  publicadoAntes?: boolean;
  error?: string;
}) {
  const [tipo, setTipo] = useState(valores.tipo || "producto_sellado");
  const esCarta = tipo === "carta_suelta";

  return (
    <form action={enviar} noValidate className="mt-8 max-w-[640px] space-y-5">
      {error && (
        <p role="alert" className="rounded-[18px] border border-[#ff453a]/30 bg-[#ff453a]/10 p-4 text-[15px]">
          {error}
        </p>
      )}
      {id && <input type="hidden" name="id" value={id} />}
      {actualizadoEn && <input type="hidden" name="actualizado_en" value={actualizadoEn} />}

      <Campo nombre="nombre" etiqueta="Nombre" error={errores.nombre}>
        <input id="nombre" name="nombre" defaultValue={valores.nombre ?? ""} maxLength={LIMITES_PRODUCTO.nombre} required className={clase(errores.nombre)} />
      </Campo>

      <Campo
        nombre="slug"
        etiqueta="Slug (parte de la dirección: /catalogo/slug)"
        error={errores.slug}
        ayuda={
          publicadoAntes
            ? "Ojo: si cambias el slug de un producto publicado, los enlaces viejos dejan de funcionar."
            : "Déjalo vacío para armarlo con el nombre."
        }
      >
        <input id="slug" name="slug" defaultValue={valores.slug ?? ""} maxLength={LIMITES_PRODUCTO.slug} className={clase(errores.slug)} />
      </Campo>

      <Campo nombre="tipo" etiqueta="Tipo" error={errores.tipo}>
        <select id="tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className={clase(errores.tipo)}>
          {TIPOS.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.valor === "carta_suelta" ? "Carta suelta" : "Producto sellado"}
            </option>
          ))}
        </select>
      </Campo>

      <Campo nombre="edicion" etiqueta="Edición" error={errores.edicion}>
        <input id="edicion" name="edicion" defaultValue={valores.edicion ?? ""} maxLength={LIMITES_PRODUCTO.edicion} className={clase(errores.edicion)} />
      </Campo>

      {esCarta ? (
        <>
          <Campo nombre="rareza" etiqueta="Rareza" error={errores.rareza}>
            <input id="rareza" name="rareza" defaultValue={valores.rareza ?? ""} maxLength={LIMITES_PRODUCTO.rareza} className={clase(errores.rareza)} />
          </Campo>
          <Campo nombre="estado" etiqueta="Estado de la carta" error={errores.estado}>
            <select id="estado" name="estado" defaultValue={valores.estado ?? ""} className={clase(errores.estado)}>
              <option value="">Elige…</option>
              {ESTADOS.map((e) => (
                <option key={e} value={e}>{e}</option>
              ))}
            </select>
          </Campo>
        </>
      ) : (
        <p className="text-[15px] text-muted">Producto sellado: estado &quot;Sellado&quot; y sin rareza.</p>
      )}

      <Campo nombre="idioma" etiqueta="Idioma" error={errores.idioma}>
        <select id="idioma" name="idioma" defaultValue={valores.idioma ?? ""} className={clase(errores.idioma)}>
          <option value="">Elige…</option>
          {IDIOMAS.map((i) => (
            <option key={i} value={i}>{i}</option>
          ))}
        </select>
      </Campo>

      <div className="grid gap-5 sm:grid-cols-2">
        <Campo nombre="precio" etiqueta="Precio en pesos (MXN)" error={errores.precio}>
          <input id="precio" name="precio" inputMode="decimal" placeholder="1250.50" defaultValue={valores.precio ?? ""} className={clase(errores.precio)} />
        </Campo>
        <Campo
          nombre="cantidad"
          etiqueta="Piezas disponibles"
          error={errores.cantidad}
          ayuda="Sin contar las apartadas en pedidos sin pagar."
        >
          <input id="cantidad" name="cantidad" inputMode="numeric" defaultValue={valores.cantidad ?? "0"} className={clase(errores.cantidad)} />
        </Campo>
      </div>

      <Campo nombre="descripcion" etiqueta="Descripción" error={errores.descripcion}>
        <textarea id="descripcion" name="descripcion" rows={4} defaultValue={valores.descripcion ?? ""} maxLength={LIMITES_PRODUCTO.descripcion} className={clase(errores.descripcion)} />
      </Campo>

      <Campo
        nombre="fotos"
        etiqueta="Fotos (una ruta por línea)"
        error={errores.fotos}
        ayuda="Por ahora, archivos dentro de public/productos/ (ej. /productos/etb-mega.jpg). Subir fotos llega en la etapa B."
      >
        <textarea id="fotos" name="fotos" rows={3} defaultValue={valores.fotos ?? ""} className={clase(errores.fotos)} />
      </Campo>

      <label className="flex items-center gap-3 text-[17px]">
        <input type="checkbox" name="publicado" value="si" defaultChecked={valores.publicado === "si"} className="size-5" />
        Publicado (visible en el catálogo). Sin marcar queda como borrador.
      </label>

      <div className="flex flex-wrap gap-3 pt-2">
        <button type="submit" disabled={enviando} className="rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white hover:bg-accent-press disabled:opacity-60">
          {enviando ? "Guardando…" : "Guardar"}
        </button>
        <Link href="/admin/productos" className="rounded-full bg-white/10 px-6 py-3 text-[17px] font-medium text-white hover:bg-white/15">
          Cancelar
        </Link>
      </div>
    </form>
  );
}

function clase(error?: string) {
  return `${ENTRADA} ${error ? "border-[#ff453a]" : "border-line"}`;
}

function Campo({
  nombre,
  etiqueta,
  error,
  ayuda,
  children,
}: {
  nombre: string;
  etiqueta: string;
  error?: string;
  ayuda?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={nombre} className="block text-[15px] text-[#c7c7cc]">
        {etiqueta}
      </label>
      {children}
      {ayuda && <p className="mt-1 text-[13px] text-muted">{ayuda}</p>}
      {error && (
        <p role="alert" className="mt-1 text-[13px] text-[#ff6961]">
          {error}
        </p>
      )}
    </div>
  );
}
