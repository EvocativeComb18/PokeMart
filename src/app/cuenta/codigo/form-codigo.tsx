"use client";

import { useActionState } from "react";
import { logout } from "@/app/login/actions";
import { verificarCodigo, type EstadoMfa } from "../acciones";

const inputCodigo =
  "rounded-xl border border-line bg-surface px-3.5 py-3 text-center text-[22px] tracking-[0.3em] text-text focus:border-transparent focus:outline-2 focus:outline-accent";

export function FormCodigo({ next }: { next: string }) {
  const [state, action, pending] = useActionState<EstadoMfa, FormData>(verificarCodigo, {});
  return (
    <div className="grid gap-6">
      <form action={action} className="grid gap-3">
        <input type="hidden" name="next" value={next} />
        <label className="grid gap-1.5 text-[13px] text-muted">
          Código de 6 dígitos
          <input
            name="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            required
            autoFocus
            className={inputCodigo}
          />
        </label>
        {state.error && (
          <p role="alert" className="text-sm text-[#ff6961]">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="mt-1.5 justify-self-start rounded-full bg-accent px-[22px] py-[11px] text-[17px] text-white transition-colors hover:bg-accent-press disabled:opacity-60"
        >
          {pending ? "Revisando…" : "Continuar"}
        </button>
      </form>
      <p className="text-[13px] text-muted">
        ¿Perdiste tu teléfono? Pide a quien administra Supabase que quite tu dispositivo; después podrás registrar uno nuevo.
      </p>
      <form action={logout}>
        <button type="submit" className="min-h-11 text-[15px] text-accent hover:underline">Cerrar sesión</button>
      </form>
    </div>
  );
}
