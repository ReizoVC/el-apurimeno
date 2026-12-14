"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@apurimeno/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@apurimeno/ui/components/card";
import {
  cantidad,
  diasEntre,
  inicioDiaLima,
  nombreDia,
  periodoDeDias,
  soles,
  sumarDias,
  type Dia,
} from "@apurimeno/formato";
import { useCarga } from "../lib/carga";
import { servidor } from "../lib/servidor";
import { Aviso } from "./comunes";
import { Barras, Metrica, Ranking, comparacion } from "./resumen";

type Modo = "semana" | "mes";

const MAXIMO_RANKING = 5;
const formatoMes = new Intl.DateTimeFormat("es-PE", {
  month: "long",
  timeZone: "UTC",
});
const nombreMes = (dia: Dia) =>
  formatoMes.format(new Date(`${dia}T12:00:00.000Z`));

/** Lunes = 0 … domingo = 6. Mediodía UTC: el día de la semana de una fecha de calendario. */
const diaDeSemana = (dia: Dia) =>
  (new Date(`${dia}T12:00:00.000Z`).getUTCDay() + 6) % 7;
const numeroDia = (dia: Dia) => Number(dia.slice(8, 10));
const ultimoDelMes = (dia: Dia) =>
  sumarDias(`${sumarDias(`${dia.slice(0, 8)}28`, 4).slice(0, 8)}01`, -1);

/** Tramos del mes para las barras: 1 al 7, 8 al 14, 15 al 21, 22 al 28 y 29 al fin. */
const TRAMOS = [
  [1, 7],
  [8, 14],
  [15, 21],
  [22, 28],
  [29, 31],
] as const;

/**
 * Los días del periodo y del periodo anterior. "A esta altura": el anterior se corta en el mismo día y a la misma
 * hora que ahora, para que la comparación sea justa con un día que todavía no termina.
 */
function periodos(modo: Modo, hoy: Dia, ahora: Date) {
  const transcurrido = ahora.getTime() - inicioDiaLima(hoy).getTime();
  if (modo === "semana") {
    const inicio = sumarDias(hoy, -diaDeSemana(hoy));
    const previoInicio = sumarDias(inicio, -7);
    return {
      inicio,
      fin: sumarDias(inicio, 6),
      previoInicio,
      previoFin: sumarDias(inicio, -1),
      previoMismoDia: sumarDias(hoy, -7),
      transcurrido,
    };
  }
  const inicio = `${hoy.slice(0, 8)}01`;
  const previoFin = sumarDias(inicio, -1);
  const previoInicio = `${previoFin.slice(0, 8)}01`;
  const mismoNumero = Math.min(numeroDia(hoy), numeroDia(previoFin));
  return {
    inicio,
    fin: ultimoDelMes(hoy),
    previoInicio,
    previoFin,
    previoMismoDia: `${previoFin.slice(0, 8)}${String(mismoNumero).padStart(2, "0")}`,
    transcurrido,
  };
}

/**
 * Resumen de la semana o del mes en curso (pedido de la propietaria, 13/12/2026): lo vendido contra el periodo
 * anterior, las barras por día o por tramo, y los primeros en productos, clientes y habitaciones (decisión 40).
 */
export function ResumenPeriodo({ hoy, ahora }: { hoy: Dia; ahora: string }) {
  const [modo, setModo] = useState<Modo>("semana");
  const p = periodos(modo, hoy, new Date(ahora));
  const datos = useCarga(async () => {
    const hastaHoy = periodoDeDias(p.inicio, hoy);
    const [actual, anteriorAqui, anterior, ocupacion, extra] =
      await Promise.all([
        servidor.reporteVentas(hastaHoy),
        servidor.reporteVentas({
          desde: inicioDiaLima(p.previoInicio).toISOString(),
          hasta: new Date(
            inicioDiaLima(p.previoMismoDia).getTime() + p.transcurrido,
          ).toISOString(),
        }),
        servidor.reporteVentas(periodoDeDias(p.previoInicio, p.previoFin)),
        servidor.reporteOcupacion(hastaHoy),
        servidor.reporteClientesYTienda(hastaHoy),
      ]);
    return { actual, anteriorAqui, anterior, ocupacion, extra };
    // Se recalcula al cambiar de modo o de día; la hora exacta no hace falta en cada vuelta.
  }, [modo, hoy]);

  const d = datos.datos;
  const porDia = (lista: { dia: string; total: number }[]) =>
    new Map(lista.map((x) => [x.dia, x.total]));

  let columnas: { rotulo: string; monto: number; anterior?: number }[] = [];
  let marcada = 0;
  if (d !== null) {
    const actual = porDia(d.actual.porDia);
    const anterior = porDia(d.anterior.porDia);
    if (modo === "semana") {
      const dias = diasEntre(p.inicio, p.fin);
      columnas = dias.map((dia) => ({
        rotulo: nombreDia(dia).slice(0, 3),
        monto: actual.get(dia) ?? 0,
        anterior: anterior.get(sumarDias(dia, -7)) ?? 0,
      }));
      marcada = dias.indexOf(hoy);
    } else {
      const sumaTramo = (mapa: Map<string, number>, a: number, b: number) =>
        [...mapa]
          .filter(([dia]) => numeroDia(dia) >= a && numeroDia(dia) <= b)
          .reduce((s, [, t]) => s + t, 0);
      const ultimo = numeroDia(p.fin);
      columnas = TRAMOS.filter(([a]) => a <= ultimo).map(([a, b]) => ({
        rotulo: `${a} al ${Math.min(b, ultimo)}`,
        monto: sumaTramo(actual, a, b),
        anterior: sumaTramo(anterior, a, b),
      }));
      marcada = TRAMOS.findIndex(
        ([a, b]) => numeroDia(hoy) >= a && numeroDia(hoy) <= b,
      );
    }
  }

  const origen = (o: string) =>
    d?.actual.porOrigen.find((x) => x.origen === o)?.total ?? 0;
  const habitaciones = origen("INGRESO_ALQUILER") + origen("HORA_ADICIONAL");
  const alquileres =
    d?.ocupacion.habitaciones.reduce((s, h) => s + h.alquileres, 0) ?? 0;
  const tienda = d?.extra.tienda ?? null;
  const contra =
    modo === "semana"
      ? "la semana pasada a esta altura"
      : `${nombreMes(p.previoInicio)} a esta altura`;
  const vendido =
    d === null
      ? null
      : comparacion(d.actual.total, d.anteriorAqui.total, contra);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">
          {modo === "semana" ? "Esta semana" : `Este mes: ${nombreMes(hoy)}`}
        </h2>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={modo === "semana" ? "default" : "outline"}
            onClick={() => setModo("semana")}
          >
            Esta semana
          </Button>
          <Button
            size="sm"
            variant={modo === "mes" ? "default" : "outline"}
            onClick={() => setModo("mes")}
          >
            Este mes
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/reportes">Otras fechas</Link>
          </Button>
        </div>
      </div>
      {datos.error !== null && <Aviso tipo="error">{datos.error}</Aviso>}
      <div className="grid gap-4 md:grid-cols-3">
        <Metrica
          rotulo="Vendido"
          valor={d === null ? "…" : soles(d.actual.total)}
          detalle={vendido?.texto}
          tono={vendido?.tono}
        />
        <Metrica
          rotulo="Habitaciones"
          valor={d === null ? "…" : soles(habitaciones)}
          detalle={`${alquileres} ${alquileres === 1 ? "alquiler" : "alquileres"}`}
        />
        <Metrica
          rotulo="Tienda"
          valor={d === null ? "…" : soles(origen("VENTA_TIENDA"))}
          detalle={
            tienda === null
              ? undefined
              : tienda.ventaConCosto === 0
                ? "Sin costos cargados para ver la ganancia"
                : `Ganancia ${soles(tienda.ganancia)}${tienda.ventaConCosto < tienda.venta ? " (en productos con costo)" : ""}`
          }
        />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>
            {modo === "semana" ? "Ventas por día" : "Ventas por semana"}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Barras columnas={columnas} marcada={marcada} />
          <p className="text-xs text-muted-foreground">
            En gris,{" "}
            {modo === "semana" ? "la semana pasada" : nombreMes(p.previoInicio)}
            .
          </p>
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Lo más vendido</CardTitle>
          </CardHeader>
          <CardContent>
            <Ranking
              vacio="No se vendieron productos."
              filas={(d?.actual.porProducto ?? [])
                .slice(0, MAXIMO_RANKING)
                .map((x) => ({
                  clave: x.productoId,
                  nombre: x.descripcion,
                  dato: `${cantidad(x.cantidad)} ${x.cantidad === 1000 ? "vendido" : "vendidos"}`,
                  monto: x.total,
                }))}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Clientes frecuentes</CardTitle>
          </CardHeader>
          <CardContent>
            {d !== null && d.extra.clientes === null ? (
              <p className="text-sm text-muted-foreground">
                Su usuario no ve los clientes.
              </p>
            ) : (
              <Ranking
                vacio="Ningún ingreso con cliente registrado."
                filas={(d?.extra.clientes ?? [])
                  .slice(0, MAXIMO_RANKING)
                  .map((c) => ({
                    clave: c.clienteId,
                    nombre: c.nombre ?? c.documento ?? "Sin nombre",
                    dato: `${c.alquileres} ${c.alquileres === 1 ? "vez" : "veces"}`,
                    monto: c.ingresos,
                  }))}
              />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Habitaciones más usadas</CardTitle>
          </CardHeader>
          <CardContent>
            <Ranking
              vacio="Ningún alquiler todavía."
              filas={(d?.ocupacion.habitaciones ?? [])
                .filter((h) => h.alquileres > 0)
                .sort(
                  (a, b) =>
                    b.alquileres - a.alquileres || b.ingresos - a.ingresos,
                )
                .slice(0, MAXIMO_RANKING)
                .map((h) => ({
                  clave: h.habitacionId,
                  nombre: `Habitación ${h.numero}`,
                  dato: `${h.alquileres} ${h.alquileres === 1 ? "vez" : "veces"}`,
                  monto: h.ingresos,
                }))}
            />
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
