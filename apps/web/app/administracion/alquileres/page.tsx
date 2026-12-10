"use client";

import { useState } from "react";
import { Card, CardContent } from "@apurimeno/ui/components/card";
import { LIMITE_HISTORIAL_ALQUILERES } from "@apurimeno/contracts";
import { periodoDeDias } from "@apurimeno/formato";
import { Aviso, CLASE_SELECT, Campo, Encabezado } from "../../../src/componentes/comunes";
import { SelectorPeriodo, hoyLima, type Dias } from "../../../src/componentes/Periodo";
import { TablaAlquileres } from "../../../src/componentes/TablaAlquileres";
import { useCarga } from "../../../src/lib/carga";
import { servidor } from "../../../src/lib/servidor";

/**
 * Historial de alquileres (decisión 32): quién alquiló qué habitación, por días de Lima y habitación. Solo con
 * `client_pricing.manage`; el cajero ve al cliente en el POS mientras ocupa la habitación, pero no tiene historial.
 */
export default function HistorialAlquileres() {
  const [dias, setDias] = useState<Dias>(() => ({ desde: hoyLima(), hasta: hoyLima() }));
  const [habitacionId, setHabitacionId] = useState("");
  const habitaciones = useCarga(() => servidor.habitaciones(), []);
  const filas = useCarga(
    () =>
      servidor.historialAlquileres({
        ...periodoDeDias(dias.desde, dias.hasta),
        habitacionId: habitacionId === "" ? undefined : habitacionId,
      }),
    [dias, habitacionId],
  );

  return (
    <>
      <Encabezado
        titulo="Historial de alquileres"
        descripcion={`Ingresos del ${dias.desde} al ${dias.hasta} (hora de Lima), con su cliente si se identificó. Datos personales: no los comparta.`}
      />
      <div className="flex flex-wrap items-end gap-3">
        <SelectorPeriodo valor={dias} onCambio={setDias} />
        <Campo etiqueta="Habitación">
          <select
            className={CLASE_SELECT}
            value={habitacionId}
            onChange={(e) => setHabitacionId(e.target.value)}
          >
            <option value="">Todas</option>
            {habitaciones.datos?.map((h) => (
              <option key={h.id} value={h.id}>
                {h.numero}
              </option>
            ))}
          </select>
        </Campo>
      </div>
      {filas.error !== null && <Aviso tipo="error">{filas.error}</Aviso>}
      {filas.datos?.length === LIMITE_HISTORIAL_ALQUILERES && (
        <Aviso tipo="error">
          Se muestran solo los {LIMITE_HISTORIAL_ALQUILERES} más recientes: acorte el periodo para ver el resto.
        </Aviso>
      )}
      <Card>
        <CardContent className="pt-4">
          {filas.datos === null ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : (
            <TablaAlquileres filas={filas.datos} />
          )}
        </CardContent>
      </Card>
    </>
  );
}
