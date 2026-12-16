"use client";

import { useEffect } from "react";
import type { Tablero } from "@apurimeno/contracts";

type HabitacionTablero = Tablero["habitaciones"][number];
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@apurimeno/ui/components/card";
import { AvisoImpresora } from "../src/componentes/AvisoImpresora";
import { Aviso, Encabezado } from "../src/componentes/comunes";
import { ResumenPeriodo } from "../src/componentes/ResumenPeriodo";
import { BarraPartes, Metrica, comparacion } from "../src/componentes/resumen";
import { useSesion } from "../src/componentes/Shell";
import { useCarga } from "../src/lib/carga";
import { nombresDeUsuarios } from "../src/lib/nombres";
import {
  diaLima,
  hora,
  inicioDiaLima,
  nombreDia,
  periodoDeDias,
  soles,
  sumarDias,
} from "@apurimeno/formato";
import { servidor } from "../src/lib/servidor";

/** Color y texto de cada habitación en el cuadro de "Habitaciones ahora", como en el POS. */
function aspecto({ habitacion, alquiler }: HabitacionTablero): {
  clase: string;
  texto: string;
} {
  if (alquiler !== null) {
    const sale = `sale ${hora(alquiler.alquiler.salidaProgramadaEn)}`;
    switch (alquiler.estadoTemporal) {
      case "EN_SOBRETIEMPO":
        return {
          clase: "border-red-600 bg-red-50 text-red-900",
          texto: sale,
        };
      case "POR_VENCER":
      case "EN_CORTESIA":
        return {
          clase: "border-amber-500 bg-amber-50 text-amber-900",
          texto: sale,
        };
      default:
        return { clase: "border-sky-600 bg-sky-50 text-sky-900", texto: sale };
    }
  }
  switch (habitacion.estado) {
    case "PENDIENTE_LIMPIEZA":
      return {
        clase: "border-violet-600 bg-violet-50 text-violet-900",
        texto: "por limpiar",
      };
    case "MANTENIMIENTO":
      return {
        clase: "border-zinc-500 bg-zinc-100 text-zinc-700",
        texto: "mantenimiento",
      };
    default:
      return {
        clase: "border-emerald-600 bg-emerald-50 text-emerald-900",
        texto: "libre",
      };
  }
}

const LEYENDA = [
  ["Libre", "bg-emerald-500"],
  ["Ocupada", "bg-sky-600"],
  ["Por vencer", "bg-amber-500"],
  ["Pasada de hora", "bg-red-600"],
  ["Por limpiar", "bg-violet-600"],
] as const;

/**
 * Vista general (pedido de la propietaria, 13/12/2026: "muy confuso"). Arriba, lo de hoy en tres números; después,
 * de dónde vino el dinero, las habitaciones por color y el resumen de la semana o del mes. Solo cobros vigentes,
 * como en Estadísticas. El día es el de Lima según la hora del servidor.
 */
export default function VistaGeneral() {
  const sesion = useSesion();
  const tablero = useCarga(() => servidor.tablero(), []);
  const turnos = useCarga(async () => {
    const [abiertos, nombre] = await Promise.all([
      servidor.turnosAbiertos(),
      nombresDeUsuarios(sesion),
    ]);
    return abiertos.map((t) => ({
      ...t,
      cajero: nombre.get(t.usuarioId) ?? t.usuarioId,
    }));
  }, [sesion]);
  const ahora = tablero.datos?.ahora ?? null;
  const hoy = ahora === null ? null : diaLima(new Date(ahora));
  const ventas = useCarga(async () => {
    if (hoy === null || ahora === null) return null;
    const ayer = sumarDias(hoy, -1);
    const transcurrido =
      new Date(ahora).getTime() - inicioDiaLima(hoy).getTime();
    const [deHoy, deAyer, metodos] = await Promise.all([
      servidor.reporteVentas(periodoDeDias(hoy, hoy)),
      servidor.reporteVentas({
        desde: inicioDiaLima(ayer).toISOString(),
        hasta: new Date(
          inicioDiaLima(ayer).getTime() + transcurrido,
        ).toISOString(),
      }),
      servidor.metodosPago(),
    ]);
    return {
      deHoy,
      deAyer,
      nombreMetodo: new Map(metodos.map((m) => [m.id, m.nombre])),
    };
  }, [hoy, ahora]);

  const { recargar: recargarTablero } = tablero;
  const { recargar: recargarTurnos } = turnos;
  useEffect(() => {
    // Al recargar el tablero cambia `ahora`, y con eso se recargan las ventas.
    const id = window.setInterval(() => {
      void recargarTablero();
      void recargarTurnos();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [recargarTablero, recargarTurnos]);

  const habitaciones = tablero.datos?.habitaciones ?? [];
  const ocupadas = habitaciones.filter((h) => h.alquiler !== null);
  const pasadas = ocupadas.filter(
    (h) => h.alquiler?.estadoTemporal === "EN_SOBRETIEMPO",
  ).length;
  const v = ventas.datos ?? null;
  const origen = (o: string) =>
    v?.deHoy.porOrigen.find((x) => x.origen === o)?.total ?? 0;
  const vendido =
    v === null
      ? null
      : comparacion(v.deHoy.total, v.deAyer.total, "ayer a esta hora");
  const cajeros = turnos.datos ?? [];

  return (
    <>
      <Encabezado
        titulo="Hoy"
        descripcion={
          ahora === null || hoy === null
            ? "Cargando…"
            : `${nombreDia(hoy)} · actualizado ${hora(ahora)}`
        }
      />
      <AvisoImpresora />
      {tablero.error !== null && <Aviso tipo="error">{tablero.error}</Aviso>}
      {ventas.error !== null && <Aviso tipo="error">{ventas.error}</Aviso>}
      {turnos.error !== null && <Aviso tipo="error">{turnos.error}</Aviso>}

      <div className="grid gap-4 md:grid-cols-3">
        <Metrica
          rotulo="Vendido hoy"
          valor={v === null ? "…" : soles(v.deHoy.total)}
          detalle={vendido?.texto}
          tono={vendido?.tono}
        />
        <Metrica
          rotulo="Habitaciones ocupadas"
          valor={`${ocupadas.length} de ${habitaciones.length}`}
          detalle={
            ocupadas.length === 0
              ? "Ninguna ocupada"
              : pasadas === 0
                ? "Todas a tiempo"
                : `${pasadas} ${pasadas === 1 ? "pasada" : "pasadas"} de hora`
          }
          tono={pasadas > 0 ? "mal" : "neutro"}
        />
        <Metrica
          rotulo={cajeros.length > 1 ? "Cajas abiertas" : "Caja abierta"}
          valor={
            turnos.datos === null
              ? "…"
              : cajeros.length === 0
                ? "Ninguna"
                : cajeros.map((t) => t.cajero).join(", ")
          }
          detalle={
            cajeros.length === 1 && cajeros[0] !== undefined
              ? `desde ${nombreDia(diaLima(cajeros[0].abiertoEn))}, ${hora(cajeros[0].abiertoEn)}`
              : undefined
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>De dónde vino el dinero hoy</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <BarraPartes
              partes={[
                {
                  rotulo: "Habitaciones",
                  monto: origen("INGRESO_ALQUILER") + origen("HORA_ADICIONAL"),
                  color: "bg-sky-600",
                },
                {
                  rotulo: "Tienda",
                  monto: origen("VENTA_TIENDA"),
                  color: "bg-emerald-600",
                },
              ]}
            />
            {v !== null && v.deHoy.porMetodoPago.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {v.deHoy.porMetodoPago
                  .map(
                    (m) =>
                      `${v.nombreMetodo.get(m.metodoPagoId) ?? m.metodoPagoId} ${soles(m.total)}`,
                  )
                  .join(" · ")}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Habitaciones ahora</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2">
              {habitaciones.map((h) => {
                const { clase, texto } = aspecto(h);
                return (
                  <div
                    key={h.habitacion.id}
                    className={`rounded-md border-2 px-1 py-1.5 text-center ${clase}`}
                  >
                    <p className="text-lg leading-tight font-bold">
                      {h.habitacion.numero}
                    </p>
                    <p className="truncate text-[11px] leading-tight">
                      {texto}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {LEYENDA.map(([rotulo, color]) => (
                <span key={rotulo} className="flex items-center gap-1.5">
                  <span
                    className={`inline-block size-2.5 rounded-sm ${color}`}
                  />
                  {rotulo}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {hoy !== null && ahora !== null && (
        <ResumenPeriodo hoy={hoy} ahora={ahora} />
      )}
    </>
  );
}
