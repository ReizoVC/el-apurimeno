import { useEffect, useState } from "react";
import type { MetodoPago, PagoEntrada } from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import { soles } from "@apurimeno/formato";

interface Props {
  /** Para no confundirlo con otro cobro en la misma pantalla, p. ej. "Cobrar deuda". */
  etiqueta?: string;
  total: number;
  pago: PagoEntrada | null;
  metodos: readonly MetodoPago[];
  /** Además de faltar el pago: lo que cada pantalla exija antes de cobrar. */
  deshabilitado: boolean;
  enviando: boolean;
  onConfirmar: () => Promise<void>;
}

/**
 * "Cobrar" con un paso intermedio: antes de registrar el cobro muestra el total, lo recibido y el vuelto en grande, para
 * que el cajero lo vea antes de entregar el cambio. Confirmar tiene el foco: Enter cobra. Si cambia el total o el pago,
 * vuelve al botón.
 */
export function BotonCobrar({
  etiqueta = "Cobrar",
  total,
  pago,
  metodos,
  deshabilitado,
  enviando,
  onConfirmar,
}: Props) {
  const [confirmando, setConfirmando] = useState(false);

  useEffect(() => setConfirmando(false), [total, pago]);

  if (!confirmando || pago === null) {
    return (
      <Button
        className="flex-1"
        disabled={pago === null || deshabilitado || enviando}
        onClick={() => setConfirmando(true)}
      >
        {`${etiqueta} ${soles(total)}`}
      </Button>
    );
  }

  const metodo = metodos.find((m) => m.id === pago.metodoPagoId);
  const recibido = pago.montoRecibido ?? total;
  return (
    <div className="flex flex-1 flex-col gap-3 rounded-md border-2 border-primary p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted-foreground">Total</span>
        <span className="text-2xl font-semibold">{soles(total)}</span>
      </div>
      {metodo?.afectaCaja === true ? (
        <>
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-muted-foreground">
              Recibido en {metodo.nombre.toLowerCase()}
            </span>
            <span className="text-lg">{soles(recibido)}</span>
          </div>
          <div className="flex items-baseline justify-between rounded-md bg-emerald-50 px-2 py-1 text-emerald-900">
            <span className="font-medium">Vuelto</span>
            <span className="text-3xl font-bold">
              {soles(recibido - total)}
            </span>
          </div>
        </>
      ) : (
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">
            {metodo?.nombre ?? "Pago"}
          </span>
          <span className="text-sm">
            {pago.referencia === null ? "" : `Operación ${pago.referencia}`}
          </span>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          autoFocus
          className="flex-1"
          disabled={enviando}
          onClick={() =>
            void onConfirmar().finally(() => setConfirmando(false))
          }
        >
          {enviando ? "Cobrando…" : "Confirmar cobro"}
        </Button>
        <Button
          variant="outline"
          disabled={enviando}
          onClick={() => setConfirmando(false)}
        >
          Volver
        </Button>
      </div>
    </div>
  );
}
