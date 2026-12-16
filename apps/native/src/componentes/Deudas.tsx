import { useState } from "react";
import type { Deuda, MetodoPago, PagoEntrada } from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import { fechaHoraCorta, soles } from "@apurimeno/formato";
import { useClaveIdempotencia } from "../lib/idempotencia";
import { mensajeDe, servidor } from "../lib/servidor";
import { Aviso } from "./Aviso";
import { BotonCobrar } from "./BotonCobrar";
import { SelectorPago } from "./SelectorPago";

/** Cobro de una deuda (decisión 44 de contracts), siempre completa: el ticket sale en el turno de quien cobra. */
export function CobrarDeuda({
  deuda,
  metodos,
  onCobrada,
  onVolver,
}: {
  deuda: Deuda;
  metodos: readonly MetodoPago[];
  onCobrada: (mensaje: string) => void;
  onVolver: () => void;
}) {
  const [pago, setPago] = useState<PagoEntrada | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [clave, renovarClave] = useClaveIdempotencia();

  const confirmar = async () => {
    if (pago === null) return;
    setEnviando(true);
    setError(null);
    try {
      const ticket = await servidor.cobrarDeuda(
        deuda.id,
        { pagos: [{ ...pago, monto: deuda.monto }] },
        clave,
      );
      renovarClave();
      const vuelto = ticket.pagos.reduce((s, p) => s + (p.vuelto ?? 0), 0);
      onCobrada(
        `Deuda cobrada: habitación ${deuda.habitacionNumero}, ${soles(ticket.total)}.` +
          (vuelto > 0 ? ` Vuelto: ${soles(vuelto)}.` : ""),
      );
    } catch (e) {
      // La clave se conserva: reintentar no cobra dos veces (RF-59).
      setError(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 text-sm">
      {error !== null && <Aviso tipo="error">{error}</Aviso>}
      <p className="flex justify-between text-base font-semibold">
        <span>Habitación {deuda.habitacionNumero}</span>
        <span>{soles(deuda.monto)}</span>
      </p>
      <SelectorPago total={deuda.monto} metodos={metodos} onCambio={setPago} />
      <div className="flex gap-2">
        <BotonCobrar
          etiqueta="Cobrar deuda"
          total={deuda.monto}
          pago={pago}
          metodos={metodos}
          deshabilitado={false}
          enviando={enviando}
          onConfirmar={confirmar}
        />
        <Button variant="outline" onClick={onVolver}>
          Volver
        </Button>
      </div>
    </div>
  );
}

const nombreDe = ({ cliente }: Deuda) =>
  [
    cliente.nombre,
    cliente.documento === null ? null : `DNI ${cliente.documento}`,
  ]
    .filter((x) => x !== null)
    .join(" · ");

/** Deudas pendientes, cada una con su cobro. Se usa en la pestaña Deudas y en el ingreso de un cliente que debe. */
export function ListaDeudas({
  deudas,
  metodos,
  onCobrada,
}: {
  deudas: readonly Deuda[];
  metodos: readonly MetodoPago[];
  onCobrada: (mensaje: string) => void;
}) {
  const [cobrando, setCobrando] = useState<string | null>(null);
  return (
    <ul className="flex flex-col divide-y rounded-md border bg-background">
      {deudas.map((d) => (
        <li key={d.id} className="p-3">
          {cobrando === d.id ? (
            <CobrarDeuda
              deuda={d}
              metodos={metodos}
              onCobrada={(mensaje) => {
                setCobrando(null);
                onCobrada(mensaje);
              }}
              onVolver={() => setCobrando(null)}
            />
          ) : (
            <div className="flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{nombreDe(d)}</p>
                <p className="text-muted-foreground">
                  Habitación {d.habitacionNumero} ·{" "}
                  {fechaHoraCorta(d.registradaEn)} · la registró{" "}
                  {d.registradaPorNombre}
                </p>
                <p className="text-muted-foreground">
                  {d.alquilerAbierto
                    ? "Sigue en la habitación"
                    : `Ya salió: ${d.motivoSalida ?? "sin motivo"}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="text-base font-semibold">
                  {soles(d.monto)}
                </span>
                <Button size="sm" onClick={() => setCobrando(d.id)}>
                  Cobrar deuda
                </Button>
              </div>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
