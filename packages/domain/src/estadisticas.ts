import type { Estadisticas, ReporteVentas } from "@apurimeno/contracts";

// Estadísticas del Dashboard (decisión 49 de contracts).

/** Lunes = 0 … domingo = 6. A mediodía UTC, la fecha de calendario no se corre con la zona. */
const diaDeSemana = (dia: string) => (new Date(`${dia}T12:00:00.000Z`).getUTCDay() + 6) % 7;

const promedio = (montos: readonly number[]) =>
  montos.length === 0 ? null : Math.round(montos.reduce((suma, m) => suma + m, 0) / montos.length);

/**
 * Cuándo se vende más, sobre los días que se le pasan (todos terminados, en orden). Un día sin ventas cuenta como cero
 * en los promedios. `ventas` son las de esos días; `turnos`, los que se abrieron en ellos y ya cerraron.
 */
export function calcularEstadisticas(
  dias: readonly string[],
  ventas: Pick<ReporteVentas, "total" | "porOrigen" | "porDia">,
  alquileres: number,
  turnos: readonly { cajero: string; vendido: number }[],
): Pick<
  Estadisticas,
  | "total"
  | "habitaciones"
  | "tienda"
  | "porDia"
  | "porDiaSemana"
  | "mejorDia"
  | "peorDia"
  | "promedioFinDeSemana"
  | "promedioLaborables"
  | "entradasPorDia"
  | "porCajero"
> {
  const totales = new Map(ventas.porDia.map((d) => [d.dia, d.total]));
  const porDia = dias.map((dia) => ({ dia, total: totales.get(dia) ?? 0 }));
  const montos = (incluir: (diaSemana: number) => boolean) => porDia.filter((d) => incluir(diaDeSemana(d.dia))).map((d) => d.total);
  const tienda = ventas.porOrigen.find((o) => o.origen === "VENTA_TIENDA")?.total ?? 0;

  // Con un solo día, o con todos iguales, no hay mejor ni peor.
  const ordenados = [...porDia].sort((a, b) => b.total - a.total);
  const mejor = ordenados[0];
  const peor = ordenados.at(-1);
  const hayDiferencia = mejor !== undefined && peor !== undefined && mejor.total > peor.total;

  const cajeros = new Map<string, number[]>();
  for (const t of turnos) cajeros.set(t.cajero, [...(cajeros.get(t.cajero) ?? []), t.vendido]);

  return {
    total: ventas.total,
    habitaciones: ventas.total - tienda,
    tienda,
    porDia,
    porDiaSemana: [0, 1, 2, 3, 4, 5, 6].map((n) => promedio(montos((d) => d === n))),
    mejorDia: hayDiferencia ? mejor : null,
    peorDia: hayDiferencia ? peor : null,
    promedioFinDeSemana: promedio(montos((d) => d >= 5)),
    promedioLaborables: promedio(montos((d) => d < 5)),
    entradasPorDia: dias.length === 0 ? null : Math.round((alquileres / dias.length) * 10) / 10,
    porCajero: [...cajeros]
      .map(([nombre, vendidos]) => ({ nombre, turnos: vendidos.length, promedio: promedio(vendidos) ?? 0 }))
      .sort((a, b) => b.promedio - a.promedio || a.nombre.localeCompare(b.nombre)),
  };
}
