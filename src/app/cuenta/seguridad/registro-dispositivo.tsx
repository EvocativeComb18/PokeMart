"use client";

import { useActionState, useState, useTransition } from "react";
import { confirmarRegistro, iniciarRegistro, type EstadoMfa } from "../acciones";

const inputCodigo =
  "rounded-xl border border-line bg-surface px-3.5 py-3 text-center text-[22px] tracking-[0.3em] text-text focus:border-transparent focus:outline-2 focus:outline-accent";
const boton =
  "justify-self-start rounded-full bg-accent px-[22px] py-[11px] text-[17px] text-white transition-colors hover:bg-accent-press disabled:opacity-60";

type Qr = { factorId: string; qr: string; secreto: string };

export function RegistroDispositivo({ primero }: { primero: boolean }) {
  const [qr, setQr] = useState<Qr | null>(null);
  const [errorInicio, setErrorInicio] = useState<string | null>(null);
  const [iniciando, startTransition] = useTransition();
  const [state, action, confirmando] = useActionState<EstadoMfa, FormData>(confirmarRegistro, {});

  function empezar() {
    setErrorInicio(null);
    startTransition(async () => {
      const r = await iniciarRegistro();
      if (r.ok) setQr({ factorId: r.factorId, qr: r.qr, secreto: r.secreto });
      else setErrorInicio(r.error);
    });
  }

  if (!qr) {
    return (
      <section className="grid gap-3">
        <button type="button" onClick={empezar} disabled={iniciando} className={boton}>
          {iniciando ? "Preparando…" : primero ? "Registrar mi teléfono" : "Agregar dispositivo de respaldo"}
        </button>
        {errorInicio && (
          <p role="alert" className="text-sm text-[#ff6961]">
            {errorInicio}
          </p>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="registro" className="grid gap-4">
      <h2 id="registro" className="text-[19px] font-semibold">Registrar dispositivo</h2>
      <ol className="grid list-decimal gap-2 pl-5 text-muted">
        <li>En tu app de autenticación, toca “Agregar” y escanea este código QR.</li>
        <li>Si no puedes escanearlo, escribe la clave que aparece abajo.</li>
        <li>Escribe el código de 6 dígitos que muestra la app.</li>
      </ol>
      {/* QR como data URI que genera Supabase (la CSP permite data: en img-src). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr.qr} alt="Código QR para tu app de autenticación" width={200} height={200} className="rounded-xl bg-white p-3" />
      <p className="text-[13px] text-muted">
        Clave: <code className="break-all text-text select-all">{qr.secreto}</code>
      </p>
      <form action={action} className="grid gap-3">
        <input type="hidden" name="factor" value={qr.factorId} />
        <label className="grid gap-1.5 text-[13px] text-muted">
          Código de 6 dígitos
          <input name="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className={inputCodigo} />
        </label>
        {state.error && (
          <p role="alert" className="text-sm text-[#ff6961]">
            {state.error}
          </p>
        )}
        <button type="submit" disabled={confirmando} className={boton}>
          {confirmando ? "Revisando…" : "Confirmar"}
        </button>
      </form>
    </section>
  );
}
