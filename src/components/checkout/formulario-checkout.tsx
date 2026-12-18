"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useSyncExternalStore } from "react";
import { cotizarCarrito } from "@/app/carrito/acciones";
import { crearPedidoYPagar, type EstadoCheckout } from "@/app/checkout/acciones";
import { BotonCompletarPago } from "@/components/checkout/pedido-pendiente";
import { reemplazar, useCarrito } from "@/lib/carrito/almacen";
import type { Cotizacion } from "@/lib/carrito/cotizar";
import { formatoMXN } from "@/lib/dinero";
import { LineaEnvio } from "@/components/carrito/linea-envio";
import { ESTADOS_REPUBLICA, LARGOS, VIGENCIA_PEDIDO_MINUTOS } from "@/lib/pedidos/reglas";
import type { Campo } from "@/lib/pedidos/validar-checkout";

type CotizacionOk = Extract<Cotizacion, { ok: true }>;

const sinSuscripcion = () => () => {};
function useMontado() {
  return useSyncExternalStore(sinSuscripcion, () => true, () => false);
}

const INICIAL: EstadoCheckout = { intento: 0 };

// Formulario de checkout. El resumen de precios viene del servidor
// (cotizarCarrito) y es solo informativo: al enviar, el servidor vuelve a
// calcular todo con los precios reales y crea el pedido.
// conCorreo: el servidor dice si hay correo configurado (si no, no se promete).
export function FormularioCheckout({ conCorreo }: { conCorreo: boolean }) {
  const montado = useMontado();
  const carrito = useCarrito();
  const [estado, enviar, enviando] = useActionState(crearPedidoYPagar, INICIAL);
  const [resumen, setResumen] = useState<CotizacionOk | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [errorResumen, setErrorResumen] = useState(false);

  useEffect(() => {
    if (!montado || carrito.length === 0) return;
    let vigente = true;
    cotizarCarrito(carrito)
      .then((r) => {
        if (!vigente) return;
        if (!r.ok) {
          setErrorResumen(true);
          return;
        }
        setErrorResumen(false);
        setResumen(r);
        if (r.avisos.length > 0) setAvisos(r.avisos);
        if (JSON.stringify(r.carrito) !== JSON.stringify(carrito)) reemplazar(r.carrito);
      })
      .catch(() => {
        if (vigente) setErrorResumen(true);
      });
    return () => {
      vigente = false;
    };
  }, [carrito, montado]);

  if (!montado) {
    return (
      <p className="mt-8 text-muted" role="status">
        Cargando…
      </p>
    );
  }

  if (carrito.length === 0) {
    return (
      <div className="mt-6 rounded-[22px] bg-surface px-6 py-12 text-center">
        <p className="text-[21px] font-semibold">Tu carrito está vacío.</p>
        <Link
          href="/catalogo"
          className="mt-6 inline-block rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white hover:bg-accent-press"
        >
          Ver catálogo
        </Link>
      </div>
    );
  }

  const errores = estado.errores ?? {};
  const valores = estado.valores ?? {};

  return (
    <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,1fr)_320px] md:items-start">
      <div className="space-y-5">
        {estado.error && (
          <div
            role="alert"
            className="rounded-[18px] border border-[#ff453a]/30 bg-[#ff453a]/10 p-4 text-[15px]"
          >
            <p>{estado.error}</p>
            {estado.revisarCarrito && (
              <Link href="/carrito" className="mt-2 inline-block text-accent hover:underline">
                Revisar carrito
              </Link>
            )}
          </div>
        )}
        {/* Fuera del formulario de datos: es otro formulario (no se pueden anidar). */}
        {estado.pendiente && (
          <div className="rounded-[18px] bg-surface p-4 text-[15px]">
            <p>Puedes terminar de pagar tu pedido #{estado.pendiente.numero}:</p>
            <div className="mt-3">
              <BotonCompletarPago pedidoId={estado.pendiente.pedidoId} />
            </div>
          </div>
        )}
        {/* key: después de cada respuesta del servidor el formulario se vuelve a
            montar con lo que la persona escribió (ya limpio). */}
        <form key={estado.intento} action={enviar} noValidate className="space-y-5">
          {/* Solo ids y cantidades. El servidor ignora cualquier otro dato. */}
          <input type="hidden" name="carrito" value={JSON.stringify(carrito)} />

          <fieldset className="space-y-4">
            <legend className="text-[21px] font-semibold">Contacto</legend>
            <CampoTexto campo="nombre" etiqueta="Nombre completo" autoComplete="name" autoCapitalize="words"
              maxLength={LARGOS.nombre[1]} valor={valores.nombre} error={errores.nombre} />
            <CampoTexto campo="email" etiqueta="Correo electrónico" tipo="email" autoComplete="email"
              inputMode="email" autoCapitalize="none" sinCorrector
              maxLength={LARGOS.email[1]} valor={valores.email} error={errores.email}
              ayuda={
              conCorreo
                ? "Te enviaremos por correo la confirmación del pago y el aviso de envío. Compartimos este correo con Mercado Pago para procesar tu pago."
                : "Lo usamos para tu pedido y para el pago con Mercado Pago."
            } />
            <CampoTexto campo="telefono" etiqueta="Teléfono (10 dígitos)" tipo="tel"
              autoComplete="tel-national" inputMode="tel" maxLength={20}
              valor={valores.telefono} error={errores.telefono} />
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="text-[21px] font-semibold">Dirección de envío</legend>
            <CampoTexto campo="calle_numero" etiqueta="Calle y número" autoComplete="address-line1"
              maxLength={LARGOS.calle_numero[1]} valor={valores.calle_numero} error={errores.calle_numero} />
            <CampoTexto campo="colonia" etiqueta="Colonia" autoComplete="address-line2"
              maxLength={LARGOS.colonia[1]} valor={valores.colonia} error={errores.colonia} />
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoTexto campo="codigo_postal" etiqueta="Código postal" autoComplete="postal-code"
                inputMode="numeric" patron="[0-9]{5}" sinCorrector maxLength={5} valor={valores.codigo_postal} error={errores.codigo_postal} />
              <CampoTexto campo="ciudad" etiqueta="Ciudad o municipio" autoComplete="address-level2"
                maxLength={LARGOS.ciudad[1]} valor={valores.ciudad} error={errores.ciudad} />
            </div>
            <div>
              <label htmlFor="estado_republica" className="block text-[15px] text-[#c7c7cc]">
                Estado
              </label>
              <select
                id="estado_republica"
                name="estado_republica"
                autoComplete="address-level1"
                required
                defaultValue={valores.estado_republica ?? ""}
                aria-invalid={errores.estado_republica ? true : undefined}
                aria-describedby={errores.estado_republica ? "error-estado_republica" : undefined}
                className={claseCampo(Boolean(errores.estado_republica))}
              >
                <option value="" disabled>
                  Elige tu estado
                </option>
                {ESTADOS_REPUBLICA.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
              {errores.estado_republica && (
                <p id="error-estado_republica" className="mt-1 text-[13px] text-[#ff6961]">
                  {errores.estado_republica}
                </p>
              )}
            </div>
            <CampoTexto campo="referencias" etiqueta="Referencias (opcional)" requerido={false}
              maxLength={LARGOS.referencias[1]} valor={valores.referencias} error={errores.referencias}
              ayuda="Entre qué calles, color de la casa, etc." />
          </fieldset>

          <div>
            {/* Toda la etiqueta es área táctil (44 px de alto como mínimo). */}
            <label className="flex min-h-11 items-start gap-3 py-1 text-[15px]">
              <input
                type="checkbox"
                name="acepta_terminos"
                required
                aria-invalid={errores.terminos ? true : undefined}
                aria-describedby={errores.terminos ? "error-terminos" : undefined}
                className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
              />
              <span>
                Acepto los{" "}
                <Link href="/terminos" target="_blank" className="text-accent hover:underline">
                  Términos y condiciones
                </Link>{" "}
                y el{" "}
                <Link href="/privacidad" target="_blank" className="text-accent hover:underline">
                  Aviso de privacidad
                </Link>
                .
              </span>
            </label>
            {errores.terminos && (
              <p id="error-terminos" className="mt-1 text-[13px] text-[#ff6961]">
                {errores.terminos}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={enviando}
            className="w-full rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white motion-safe:transition-colors hover:bg-accent-press disabled:cursor-wait disabled:opacity-60"
          >
            {enviando ? "Creando tu pedido…" : "Ir a pagar con Mercado Pago"}
          </button>
          <p className="text-[13px] text-muted">
            Al continuar apartamos tus piezas por {VIGENCIA_PEDIDO_MINUTOS} minutos mientras
            pagas. El pago se hace en el sitio de Mercado Pago; nosotros nunca vemos ni
            guardamos los datos de tu tarjeta.
          </p>
          <p className="text-[13px] text-muted">
            ¿Dudas sobre el envío o las devoluciones? Revisa{" "}
            <Link href="/envios-y-devoluciones" target="_blank" className="text-accent hover:underline">
              Envíos y devoluciones
            </Link>{" "}
            y las{" "}
            <Link href="/preguntas-frecuentes" target="_blank" className="text-accent hover:underline">
              Preguntas frecuentes
            </Link>
            .
          </p>
        </form>
      </div>

      <aside aria-label="Resumen del pedido" className="rounded-[22px] bg-surface p-6 md:sticky md:top-[72px]">
        <h2 className="text-[21px] font-semibold">Resumen</h2>
        {avisos.length > 0 && (
          <ul role="status" className="mt-3 list-disc space-y-1 pl-5 text-[13px] text-[#ffd60a]">
            {avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
        {errorResumen && (
          <p role="alert" className="mt-3 text-[13px] text-[#ff6961]">
            No pudimos actualizar los precios. Igual se calcularán al crear tu pedido.
          </p>
        )}
        {resumen ? (
          <>
            <ul className="mt-4 space-y-2 text-[15px]">
              {resumen.lineas.map((l) => (
                <li key={l.id} className="flex justify-between gap-3">
                  <span className="min-w-0 text-[#c7c7cc]">
                    {l.nombre} × {l.cantidad}
                  </span>
                  <span className="shrink-0 tabular-nums">{formatoMXN(l.subtotalCentavos)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-2 border-t border-white/8 pt-4 text-[15px]">
              <div className="flex justify-between">
                <dt className="text-[#c7c7cc]">Subtotal</dt>
                <dd className="tabular-nums">{formatoMXN(resumen.subtotalCentavos)}</dd>
              </div>
              <LineaEnvio
                envioCentavos={resumen.envioCentavos}
                envioGratis={resumen.envioGratis}
                faltanParaEnvioGratisCentavos={resumen.faltanParaEnvioGratisCentavos}
              />
              <div className="flex justify-between border-t border-white/8 pt-3 text-[19px] font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatoMXN(resumen.totalCentavos)}</dd>
              </div>
            </dl>
          </>
        ) : (
          !errorResumen && (
            <p className="mt-4 text-[15px] text-muted" role="status">
              Calculando…
            </p>
          )
        )}
      </aside>
    </div>
  );
}

function claseCampo(conError: boolean) {
  return `mt-1 block w-full rounded-[12px] border bg-surface-2 px-4 py-3 text-[17px] text-text placeholder:text-muted ${
    conError ? "border-[#ff453a]" : "border-line"
  }`;
}

function CampoTexto({
  campo,
  etiqueta,
  tipo = "text",
  autoComplete,
  inputMode,
  autoCapitalize,
  sinCorrector = false,
  patron,
  maxLength,
  valor,
  error,
  ayuda,
  requerido = true,
}: {
  campo: Campo;
  etiqueta: string;
  tipo?: "text" | "email" | "tel";
  autoComplete?: string;
  inputMode?: "text" | "numeric" | "tel" | "email";
  /** Teclado del celular: "words" para nombres, "none" para el correo. */
  autoCapitalize?: "none" | "words" | "sentences";
  /** Sin corrector ni autocorrección (correo, código postal). */
  sinCorrector?: boolean;
  /** pattern del navegador (solo ayuda; el servidor valida de todos modos). */
  patron?: string;
  maxLength: number;
  valor?: string;
  error?: string;
  ayuda?: string;
  requerido?: boolean;
}) {
  const descripciones = [error ? `error-${campo}` : null, ayuda ? `ayuda-${campo}` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div>
      <label htmlFor={campo} className="block text-[15px] text-[#c7c7cc]">
        {etiqueta}
      </label>
      <input
        id={campo}
        name={campo}
        type={tipo}
        autoComplete={autoComplete}
        inputMode={inputMode}
        autoCapitalize={autoCapitalize}
        autoCorrect={sinCorrector ? "off" : undefined}
        spellCheck={sinCorrector ? false : undefined}
        pattern={patron}
        maxLength={maxLength}
        required={requerido}
        defaultValue={valor ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={descripciones || undefined}
        className={claseCampo(Boolean(error))}
      />
      {ayuda && (
        <p id={`ayuda-${campo}`} className="mt-1 text-[13px] text-muted">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={`error-${campo}`} className="mt-1 text-[13px] text-[#ff6961]">
          {error}
        </p>
      )}
    </div>
  );
}
