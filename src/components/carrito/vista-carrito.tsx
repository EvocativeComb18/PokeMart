"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cotizarCarrito } from "@/app/carrito/acciones";
import { ProductoImagen } from "@/components/producto-imagen";
import {
  cambiarCantidad,
  quitar,
  reemplazar,
  useAlmacenDisponible,
  useCarrito,
} from "@/lib/carrito/almacen";
import type { Cotizacion, LineaCotizada } from "@/lib/carrito/cotizar";
import { formatoMXN } from "@/lib/dinero";
import { LineaEnvio } from "./linea-envio";

type CotizacionOk = Extract<Cotizacion, { ok: true }>;

const ERROR_CONEXION =
  "No pudimos conectar con la tienda. Revisa tu conexión e intenta de nuevo.";

// true solo en el navegador, después de cargar (el servidor no ve el carrito).
const sinSuscripcion = () => () => {};
function useMontado() {
  return useSyncExternalStore(sinSuscripcion, () => true, () => false);
}

// Pantalla del carrito. Los precios, subtotales, envío y total SIEMPRE vienen
// del servidor (cotizarCarrito). Del navegador solo salen ids y cantidades.
export function VistaCarrito() {
  const montado = useMontado();
  const carrito = useCarrito();
  const almacenDisponible = useAlmacenDisponible();

  const [cotizacion, setCotizacion] = useState<CotizacionOk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  // Avisos del servidor (producto agotado, cantidad ajustada...). Se quedan
  // visibles hasta que el usuario los cierre o cambie algo.
  const [avisos, setAvisos] = useState<string[]>([]);
  const [reintentos, setReintentos] = useState(0);
  // Número de la última petición: las respuestas viejas se ignoran.
  const ultimaPeticion = useRef(0);

  useEffect(() => {
    if (!montado) return;
    const numero = ++ultimaPeticion.current;
    // Espera breve: si el usuario pulsa + varias veces, se pide una sola vez.
    const espera = setTimeout(async () => {
      if (carrito.length === 0) {
        setCargando(false);
        setError(null);
        return;
      }
      setCargando(true);
      let respuesta: Cotizacion;
      try {
        respuesta = await cotizarCarrito(carrito);
      } catch {
        respuesta = { ok: false, error: ERROR_CONEXION };
      }
      if (numero !== ultimaPeticion.current) return;
      setCargando(false);
      if (!respuesta.ok) {
        setError(respuesta.error);
        return;
      }
      setError(null);
      setCotizacion(respuesta);
      if (respuesta.avisos.length > 0) setAvisos(respuesta.avisos);
      // El servidor corrigió algo (agotado, sin stock suficiente...): se
      // guarda el carrito corregido para que el contador también cambie.
      if (JSON.stringify(respuesta.carrito) !== JSON.stringify(carrito)) {
        reemplazar(respuesta.carrito);
      }
    }, 250);
    return () => clearTimeout(espera);
  }, [carrito, montado, reintentos]);

  if (!montado) {
    return (
      <p className="mt-8 text-muted" role="status">
        Cargando tu carrito…
      </p>
    );
  }

  const cambiar = (id: string, cantidad: number) => {
    setAvisos([]);
    cambiarCantidad(id, cantidad);
  };
  const eliminar = (id: string) => {
    setAvisos([]);
    quitar(id);
  };

  return (
    <div className="mt-6">
      {!almacenDisponible && (
        <p className="mb-6 rounded-[18px] bg-surface p-4 text-[15px] text-[#c7c7cc]">
          Tu navegador no nos deja guardar el carrito (puede pasar en modo privado). Lo
          que agregues se perderá al cerrar esta pestaña.
        </p>
      )}

      <div role="status" aria-live="polite">
        {avisos.length > 0 && (
          <div className="mb-6 rounded-[18px] border border-[#ffd60a]/30 bg-[#ffd60a]/10 p-4 text-[15px]">
            <ul className="list-disc space-y-1 pl-5">
              {avisos.map((aviso) => (
                <li key={aviso}>{aviso}</li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setAvisos([])}
              className="mt-3 inline-flex min-h-11 items-center text-accent hover:underline"
            >
              Entendido
            </button>
          </div>
        )}
      </div>

      {carrito.length === 0 ? (
        <CarritoVacio />
      ) : !cotizacion ? (
        error ? (
          <ErrorConReintento mensaje={error} onReintentar={() => setReintentos((n) => n + 1)} />
        ) : (
          <p className="mt-2 text-muted" role="status">
            Calculando precios…
          </p>
        )
      ) : (
        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_320px] md:items-start">
          <ul className="divide-y divide-white/8 border-y border-white/8">
            {cotizacion.lineas.map((linea) => {
              const local = carrito.find((l) => l.id === linea.id);
              // Ya se quitó en el navegador; desaparece sin esperar al servidor.
              if (!local) return null;
              return (
                <Linea
                  key={linea.id}
                  linea={linea}
                  cantidad={local.cantidad}
                  onCambiar={(n) => cambiar(linea.id, n)}
                  onQuitar={() => eliminar(linea.id)}
                />
              );
            })}
          </ul>

          <Resumen
            cotizacion={cotizacion}
            cargando={cargando}
            error={error}
            onReintentar={() => setReintentos((n) => n + 1)}
          />
        </div>
      )}
    </div>
  );
}

function CarritoVacio() {
  return (
    <div className="mt-2 rounded-[22px] bg-surface px-6 py-12 text-center">
      <p className="text-[21px] font-semibold">Tu carrito está vacío.</p>
      <p className="mt-2 text-[15px] text-muted">
        Explora el catálogo y agrega lo que te guste.
      </p>
      <Link
        href="/catalogo"
        className="mt-6 inline-block rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white motion-safe:transition-colors hover:bg-accent-press"
      >
        Ver catálogo
      </Link>
    </div>
  );
}

function ErrorConReintento({
  mensaje,
  onReintentar,
}: {
  mensaje: string;
  onReintentar: () => void;
}) {
  return (
    <div role="alert" className="mt-2 rounded-[18px] border border-[#ff453a]/30 bg-[#ff453a]/10 p-4 text-[15px]">
      <p>{mensaje}</p>
      <button type="button" onClick={onReintentar} className="mt-3 inline-flex min-h-11 items-center text-accent hover:underline">
        Reintentar
      </button>
    </div>
  );
}

function Linea({
  linea,
  cantidad,
  onCambiar,
  onQuitar,
}: {
  linea: LineaCotizada;
  cantidad: number;
  onCambiar: (cantidad: number) => void;
  onQuitar: () => void;
}) {
  const boton =
    "grid h-11 w-11 place-items-center rounded-full bg-surface-2 text-[19px] leading-none motion-safe:transition-colors hover:bg-line disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <li className="flex gap-4 py-5">
      <Link href={`/catalogo/${linea.slug}`} className="w-20 shrink-0 sm:w-24" tabIndex={-1}>
        <ProductoImagen
          nombre={linea.nombre}
          slug={linea.slug}
          tipo={linea.tipo}
          fotos={linea.foto ? [linea.foto] : []}
          sizes="96px"
        />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/catalogo/${linea.slug}`}
              className="text-[17px] font-semibold hover:underline"
            >
              {linea.nombre}
            </Link>
            <p className="text-[13px] text-muted">
              {linea.tipo === "producto_sellado" ? "Producto sellado" : "Carta suelta"} ·{" "}
              {linea.edicion}
            </p>
            <p className="mt-1 text-[15px] text-[#c7c7cc]">
              {formatoMXN(linea.precioUnitarioCentavos)} c/u
            </p>
          </div>
          <p className="shrink-0 text-[17px] font-semibold tabular-nums">
            {formatoMXN(linea.subtotalCentavos)}
          </p>
        </div>

        <div className="mt-3 flex items-center gap-3">
          <div className="flex items-center gap-2" role="group" aria-label={`Cantidad de ${linea.nombre}`}>
            <button
              type="button"
              className={boton}
              disabled={cantidad <= 1}
              onClick={() => onCambiar(cantidad - 1)}
              aria-label={`Quitar una pieza de ${linea.nombre}`}
            >
              −
            </button>
            <output className="min-w-6 text-center text-[17px] tabular-nums" aria-live="polite">
              {cantidad}
            </output>
            <button
              type="button"
              className={boton}
              disabled={cantidad >= linea.maxPermitido}
              onClick={() => onCambiar(cantidad + 1)}
              aria-label={`Agregar una pieza de ${linea.nombre}`}
            >
              +
            </button>
          </div>
          <button
            type="button"
            onClick={onQuitar}
            className="ml-auto inline-flex min-h-11 items-center px-1 text-[15px] text-accent hover:underline"
          >
            Quitar
          </button>
        </div>
        {cantidad >= linea.maxPermitido && (
          <p className="mt-2 text-[13px] text-muted">
            Es la cantidad máxima disponible para este producto.
          </p>
        )}
      </div>
    </li>
  );
}

function Resumen({
  cotizacion,
  cargando,
  error,
  onReintentar,
}: {
  cotizacion: CotizacionOk;
  cargando: boolean;
  error: string | null;
  onReintentar: () => void;
}) {
  return (
    <aside
      aria-label="Resumen del pedido"
      aria-busy={cargando}
      className="rounded-[22px] bg-surface p-6 md:sticky md:top-[72px]"
    >
      <h2 className="text-[21px] font-semibold">Resumen</h2>
      <dl
        className={`mt-4 space-y-2 text-[15px] motion-safe:transition-opacity ${cargando ? "opacity-50" : ""}`}
      >
        <div className="flex justify-between">
          <dt className="text-[#c7c7cc]">Subtotal</dt>
          <dd className="tabular-nums">{formatoMXN(cotizacion.subtotalCentavos)}</dd>
        </div>
        <LineaEnvio
          envioCentavos={cotizacion.envioCentavos}
          envioGratis={cotizacion.envioGratis}
          faltanParaEnvioGratisCentavos={cotizacion.faltanParaEnvioGratisCentavos}
        />
        <div className="flex justify-between border-t border-white/8 pt-3 text-[19px] font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatoMXN(cotizacion.totalCentavos)}</dd>
        </div>
      </dl>
      <p className="mt-2 min-h-[1.25em] text-[13px] text-muted" role="status">
        {cargando ? "Actualizando precios…" : ""}
      </p>

      {error && (
        <div role="alert" className="mt-2 text-[13px] text-[#ff6961]">
          {error}{" "}
          <button type="button" onClick={onReintentar} className="inline-flex min-h-11 items-center text-accent hover:underline">
            Reintentar
          </button>
        </div>
      )}

      <Link
        href="/checkout"
        aria-disabled={cargando || Boolean(error)}
        className="mt-4 block w-full rounded-full bg-accent px-6 py-3 text-center text-[17px] font-medium text-white motion-safe:transition-colors hover:bg-accent-press aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        Continuar al pago
      </Link>
      <p className="mt-3 text-[13px] text-muted">
        Pagas en el sitio de Mercado Pago. Los precios y el stock se confirman al crear
        tu pedido.
      </p>
    </aside>
  );
}
