import { DatoNegocio, Pendiente } from "@/components/legal";
import { esPendiente, NEGOCIO } from "@/config/negocio";

// Política de devoluciones para /terminos y /envios-y-devoluciones.
//
// Mientras NEGOCIO.casosDevolucion siga pendiente, se muestra un BORRADOR de
// política (marcado como tal y pendiente de revisión legal) con los casos
// que pidió Fernando (2026-12-18):
//   1. producto dañado o distinto al descrito;
//   2. 5 días hábiles para arrepentirse de un producto SELLADO sin uso.
// Nunca se escribe que "no hay cambios ni devoluciones" (la ley no lo permite).
// Cuando Javi y la persona abogada aprueben la política, se llenan
// casosDevolucion y condicionesDevolucion en src/config/negocio.ts y este
// borrador deja de mostrarse solo.
export function PoliticaDevoluciones() {
  if (!esPendiente(NEGOCIO.casosDevolucion)) {
    return (
      <>
        <p>Aceptamos devoluciones en estos casos:</p>
        <DatoNegocio dato={NEGOCIO.casosDevolucion}>
          {(casos) => (
            <ul>
              {casos.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </DatoNegocio>
        <p>
          <DatoNegocio dato={NEGOCIO.condicionesDevolucion} />
        </p>
      </>
    );
  }

  return (
    <div
      role="note"
      data-borrador-legal="devoluciones"
      className="space-y-3 rounded-[18px] border border-[#ffd60a]/40 bg-[#ffd60a]/5 p-4"
    >
      <p>
        <strong>BORRADOR de política de devoluciones, pendiente de revisión legal.</strong> Todavía
        no es definitiva.
      </p>
      <ol className="space-y-3 [&>li]:ml-5 [&>li]:list-decimal">
        <li>
          <strong>Producto dañado o distinto al que compraste.</strong> Avísanos dentro de{" "}
          <DatoNegocio dato={NEGOCIO.diasParaReportarProblema}>{(d) => `${d} días naturales`}</DatoNegocio>{" "}
          desde que lo recibes, escribiendo a <DatoNegocio dato={NEGOCIO.correoContacto} /> con tu
          número de pedido y fotos del paquete y del producto. Revisamos tu caso y te respondemos con
          la solución: <Pendiente>cambio por el mismo producto si hay existencias, reembolso, quién
          paga el envío de regreso y en cuánto tiempo se reembolsa</Pendiente>.
        </li>
        <li>
          <strong>Si te arrepientes de un producto sellado.</strong> Puedes devolver un producto
          sellado que no hayas abierto ni usado, en su empaque original y sin daños, dentro de los{" "}
          <strong>5 días hábiles</strong> siguientes a que lo recibes. Escríbenos a{" "}
          <DatoNegocio dato={NEGOCIO.correoContacto} /> antes de enviarlo.{" "}
          <Pendiente>quién paga el envío de regreso, cómo se entrega el producto y en cuánto tiempo
          se reembolsa</Pendiente>
        </li>
        <li>
          <Pendiente>qué aplica a las cartas sueltas (arrepentimiento y estado de
          conservación)</Pendiente>
        </li>
      </ol>
    </div>
  );
}
