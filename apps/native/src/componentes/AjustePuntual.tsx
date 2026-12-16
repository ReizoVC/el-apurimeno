import { useEffect, useState } from "react";
import type { AjusteEntrada } from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import { Input } from "@apurimeno/ui/components/input";
import { leerSoles, soles } from "@apurimeno/formato";
import { Campo } from "./Campo";

interface Props {
  /** Hasta dónde puede bajar: el total calculado en tienda (RN-18), la habitación al ingresar, 0 en horas. */
  minimo: number;
  /** En tienda sí; en las horas adicionales es opcional (decisión 39 de contracts). */
  motivoObligatorio?: boolean;
  onCambio: (ajuste: AjusteEntrada | null) => void;
}

/**
 * Ajuste puntual (CU-10): cerrado por defecto. Solo se muestra a quien tiene el permiso del ajuste; que el monto
 * no baje del mínimo y que haya motivo lo vuelve a validar el servidor (ADJUSTMENT_BELOW_MINIMUM, REASON_REQUIRED).
 */
export function AjustePuntual({
  minimo,
  motivoObligatorio = true,
  onCambio,
}: Props) {
  const [abierto, setAbierto] = useState(false);
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const centimos = leerSoles(monto);

  useEffect(() => {
    onCambio(
      abierto && centimos !== null ? { montoAjustado: centimos, motivo } : null,
    );
  }, [abierto, centimos, motivo, onCambio]);

  if (!abierto) {
    return (
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full border-2 text-base font-bold"
        onClick={() => setAbierto(true)}
      >
        Ajustar precio
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-md border border-dashed p-3">
      <div className="flex items-center justify-between text-sm font-medium">
        Ajuste puntual
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setAbierto(false)}
        >
          Quitar
        </Button>
      </div>
      <Campo
        etiqueta="Nuevo total (S/)"
        ayuda={
          minimo > 0 ? `No puede ser menor a ${soles(minimo)}.` : undefined
        }
      >
        <Input
          inputMode="decimal"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
        />
      </Campo>
      <Campo
        etiqueta={
          motivoObligatorio ? "Motivo (obligatorio)" : "Motivo (opcional)"
        }
      >
        <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
    </div>
  );
}
