import type { ReactNode } from "react";
import { soles } from "@apurimeno/formato";

/** Número grande con su rótulo y una línea debajo (comparación o detalle). */
export function Metrica({
  rotulo,
  valor,
  detalle,
  tono = "neutro",
}: {
  rotulo: string;
  valor: string;
  detalle?: ReactNode;
  tono?: "neutro" | "bien" | "mal";
}) {
  const color =
    tono === "bien"
      ? "text-emerald-700"
      : tono === "mal"
        ? "text-red-700"
        : "text-muted-foreground";
  return (
    <div className="rounded-lg border bg-background p-4">
      <p className="text-sm text-muted-foreground">{rotulo}</p>
      <p className="text-3xl font-bold tracking-tight">{valor}</p>
      {detalle !== undefined && <p className={`text-sm ${color}`}>{detalle}</p>}
    </div>
  );
}

/** "S/ 18.00 más que ayer a esta hora", o "igual que …". El tono lo da el signo. */
export function comparacion(
  actual: number,
  anterior: number,
  contra: string,
): { texto: string; tono: "neutro" | "bien" | "mal" } {
  const diferencia = actual - anterior;
  if (diferencia === 0) return { texto: `Igual que ${contra}`, tono: "neutro" };
  const porcentaje =
    anterior === 0
      ? ""
      : ` (${Math.round((Math.abs(diferencia) / anterior) * 100)}%)`;
  return diferencia > 0
    ? {
        texto: `↑ ${soles(diferencia)} más que ${contra}${porcentaje}`,
        tono: "bien",
      }
    : {
        texto: `↓ ${soles(-diferencia)} menos que ${contra}${porcentaje}`,
        tono: "mal",
      };
}

/** Partes de un total en una sola barra, con su leyenda. */
export function BarraPartes({
  partes,
}: {
  partes: { rotulo: string; monto: number; color: string }[];
}) {
  const total = partes.reduce((s, p) => s + p.monto, 0);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-7 overflow-hidden rounded-md bg-muted">
        {total > 0 &&
          partes.map((p) =>
            p.monto > 0 ? (
              <div
                key={p.rotulo}
                className={p.color}
                style={{ width: `${(p.monto / total) * 100}%` }}
              />
            ) : null,
          )}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {partes.map((p) => (
          <span key={p.rotulo} className="flex items-center gap-1.5">
            <span className={`inline-block size-3 rounded-sm ${p.color}`} />
            {p.rotulo} <span className="font-medium">{soles(p.monto)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Barras verticales por día o por semana. `anterior` (opcional) va como barra gris al lado, para comparar con el
 * periodo pasado. La barra marcada es la de hoy o la semana en curso; sin marcada, todas van iguales. `monto` null: no
 * hay dato para esa columna.
 */
export function Barras({
  columnas,
  marcada,
}: {
  columnas: { rotulo: string; monto: number | null; anterior?: number }[];
  marcada?: number;
}) {
  const maximo = Math.max(
    1,
    ...columnas.flatMap((c) => [c.monto ?? 0, c.anterior ?? 0]),
  );
  const altura = (monto: number) => `${Math.round((monto / maximo) * 100)}%`;
  return (
    <div className="flex h-44 items-end gap-3">
      {columnas.map((c, i) => (
        <div
          key={c.rotulo}
          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
        >
          <span className="text-xs text-muted-foreground">
            {c.monto === null ? "—" : soles(c.monto)}
          </span>
          <div className="flex h-28 w-full items-end justify-center gap-1">
            {c.anterior !== undefined && (
              <div
                className={`w-1/3 rounded-t ${marcada === undefined ? "bg-zinc-400" : "bg-zinc-200"}`}
                style={{ height: altura(c.anterior) }}
                title={`Antes: ${soles(c.anterior)}`}
              />
            )}
            <div
              className={`rounded-t ${c.anterior !== undefined ? "w-1/3" : "w-2/3"} ${marcada === undefined || i === marcada ? "bg-sky-600" : "bg-sky-300"}`}
              style={{ height: altura(c.monto ?? 0) }}
            />
          </div>
          <span className="truncate text-xs text-muted-foreground">
            {c.rotulo}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Lista corta de los primeros: nombre a la izquierda, dato y monto a la derecha. */
export function Ranking({
  filas,
  vacio,
}: {
  filas: { clave: string; nombre: string; dato: string; monto: number }[];
  vacio: string;
}) {
  if (filas.length === 0)
    return <p className="text-sm text-muted-foreground">{vacio}</p>;
  return (
    <ol className="flex flex-col divide-y text-sm">
      {filas.map((f, i) => (
        <li key={f.clave} className="flex items-center gap-3 py-2">
          <span className="w-4 text-muted-foreground">{i + 1}</span>
          <span className="min-w-0 flex-1 truncate font-medium">
            {f.nombre}
          </span>
          <span className="text-muted-foreground">{f.dato}</span>
          <span className="w-20 text-right">{soles(f.monto)}</span>
        </li>
      ))}
    </ol>
  );
}
