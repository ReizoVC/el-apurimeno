import type { Centimos } from "@apurimeno/contracts";
import { soles } from "@apurimeno/formato";
import { ErrorNegocio } from "./errores.js";

/**
 * Salida de una habitación que nadie pagó (decisión 44): se puede registrar, con motivo, y la deuda queda a nombre del
 * cliente. Devuelve el motivo limpio, o null si no hay deuda.
 */
export function motivoSalidaConDeuda(montoPendiente: Centimos | null, motivo: string | null | undefined): string | null {
  if (montoPendiente === null) return null;
  const limpio = motivo?.trim() ?? "";
  if (limpio === "") {
    throw new ErrorNegocio("REASON_REQUIRED", `La habitación debe ${soles(montoPendiente)}. Cóbrela o indique por qué sale sin pagar.`);
  }
  return limpio;
}
