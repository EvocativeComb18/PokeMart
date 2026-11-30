import Link from "next/link";
import { CONTENEDOR } from "@/components/contenedor";

// Se muestra cuando el producto no existe o ya no está activo.
export default function ProductoNoEncontrado() {
  return (
    <div className={`pt-20 text-center ${CONTENEDOR}`}>
      <h1 className="text-[clamp(28px,4vw,40px)] font-bold tracking-[-0.03em]">
        Este producto no está disponible.
      </h1>
      <p className="mt-3 text-[17px] text-muted">
        Puede que ya no exista o que el enlace esté mal escrito.
      </p>
      <Link
        href="/catalogo"
        className="mt-7 inline-block rounded-full bg-accent px-[22px] py-[11px] text-[17px] text-white transition-colors hover:bg-accent-press"
      >
        Ver catálogo
      </Link>
    </div>
  );
}
