"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { login, type LoginState } from "./actions";

const input =
  "rounded-xl border border-line bg-surface px-3.5 py-3 text-base text-text focus:border-transparent focus:outline-2 focus:outline-accent";

export function LoginForm() {
  const next = useSearchParams().get("next") ?? "";
  const [state, action, pending] = useActionState<LoginState, FormData>(
    login,
    {},
  );

  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="next" value={next} />
      <label className="grid gap-1.5 text-[13px] text-muted">
        Correo
        <input name="email" type="email" autoComplete="email" required className={input} />
      </label>
      <label className="grid gap-1.5 text-[13px] text-muted">
        Contraseña
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={input}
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
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
