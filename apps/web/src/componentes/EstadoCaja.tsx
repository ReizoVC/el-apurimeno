import type { Turno } from "@apurimeno/contracts";
import { soles } from "@apurimeno/formato";

/** Cómo quedó la caja de un turno. El rojo es solo para lo que hay que revisar. */
export function EstadoCaja({ turno }: { turno: Turno }) {
  if (turno.estado === "ABIERTO")
    return <span className="text-muted-foreground">Caja abierta</span>;
  if (turno.diferencia === null)
    return (
      <span className="font-medium text-amber-700">No se contó el dinero</span>
    );
  if (turno.diferencia === 0)
    return (
      <span className="font-medium text-emerald-700">✓ Caja cuadrada</span>
    );
  return (
    <span className="font-medium text-destructive">
      ⚠ {turno.diferencia < 0 ? "Faltan" : "Sobran"}{" "}
      {soles(Math.abs(turno.diferencia))}
    </span>
  );
}
