"use client";

import { useState, type ComponentProps } from "react";
import type {
  OrigenTicket,
  ReporteOcupacion,
  ReporteVentas,
} from "@apurimeno/contracts";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@apurimeno/ui/components/alert";
import { Badge } from "@apurimeno/ui/components/badge";
import { Button } from "@apurimeno/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@apurimeno/ui/components/card";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@apurimeno/ui/components/table";
import { Aviso, Encabezado } from "../../src/componentes/comunes";
import {
  SelectorPeriodo,
  hoyLima,
  type Dias,
} from "../../src/componentes/Periodo";
import { useCarga } from "../../src/lib/carga";
import { periodoDeDias } from "@apurimeno/formato";
import { soles } from "@apurimeno/formato";
import { servidor } from "../../src/lib/servidor";

type Pestana = "ventas" | "ocupacion";

/**
 * Reportes por periodo (§25, RF-47, RF-48) sobre las rutas del servidor; la agregación es de @apurimeno/domain.
 * El periodo son días de Lima, ambos incluidos.
 */
export default function Reportes() {
  const [dias, setDias] = useState<Dias>(() => ({
    desde: hoyLima(),
    hasta: hoyLima(),
  }));
  const [pestana, setPestana] = useState<Pestana>("ventas");

  const datos = useCarga(async () => {
    const periodo = periodoDeDias(dias.desde, dias.hasta);
    const [ventas, ocupacion, metodos] = await Promise.all([
      servidor.reporteVentas(periodo),
      servidor.reporteOcupacion(periodo),
      servidor.metodosPago(),
    ]);
    return {
      ventas,
      ocupacion,
      metodo: new Map(metodos.map((m) => [m.id, m.nombre])),
    };
  }, [dias]);

  return (
    <>
      <Encabezado
        titulo="Reportes"
        descripcion={`Del ${dias.desde} al ${dias.hasta} (hora de Lima)`}
      />
      <SelectorPeriodo valor={dias} onCambio={setDias} />
      <div className="flex gap-1" role="tablist">
        {(
          [
            ["ventas", "Ventas"],
            ["ocupacion", "Ocupación"],
          ] as const
        ).map(([id, etiqueta]) => (
          <Button
            key={id}
            role="tab"
            aria-selected={pestana === id}
            variant={pestana === id ? "secondary" : "ghost"}
            onClick={() => setPestana(id)}
          >
            {etiqueta}
          </Button>
        ))}
      </div>
      {datos.error !== null && <Aviso tipo="error">{datos.error}</Aviso>}
      {datos.cargando && datos.datos === null && (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      )}
      {datos.datos !== null && pestana === "ventas" && (
        <Ventas reporte={datos.datos.ventas} metodo={datos.datos.metodo} />
      )}
      {datos.datos !== null && pestana === "ocupacion" && (
        <Ocupacion reporte={datos.datos.ocupacion} />
      )}
    </>
  );
}

function Tarjeta({
  titulo,
  children,
}: {
  titulo: string;
  children: ComponentProps<typeof CardContent>["children"];
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{titulo}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function TablaMontos({
  filas,
  total,
  columna,
}: {
  filas: { clave: string; etiqueta: string; total: number }[];
  total: number;
  columna: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{columna}</TableHead>
          <TableHead className="text-right">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {filas.map((f) => (
          <TableRow key={f.clave}>
            <TableCell>{f.etiqueta}</TableCell>
            <TableCell className="text-right">{soles(f.total)}</TableCell>
          </TableRow>
        ))}
        {filas.length === 0 && (
          <TableRow>
            <TableCell colSpan={2} className="text-muted-foreground">
              Sin cobros en el periodo.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell>Total</TableCell>
          <TableCell className="text-right">{soles(total)}</TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}

function Ventas({
  reporte,
  metodo,
}: {
  reporte: ReporteVentas;
  metodo: Map<string, string>;
}) {
  const origen = (o: OrigenTicket) =>
    reporte.porOrigen.find((x) => x.origen === o)?.total ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <Alert>
        <AlertTitle>Qué cuenta como venta</AlertTitle>
        <AlertDescription>
          Los cobros emitidos en el periodo (ingresos, horas adicionales y
          ventas de tienda) que siguen vigentes. Un cobro anulado no cuenta, y
          su ticket compensatorio (la devolución) tampoco: los dos quedan fuera.
          Los movimientos manuales de caja no son ventas.
        </AlertDescription>
      </Alert>
      <div className="flex gap-8">
        <div>
          <p className="text-3xl font-bold">{soles(reporte.total)}</p>
          <p className="text-sm text-muted-foreground">Total vendido</p>
        </div>
        <div>
          <p className="text-3xl font-bold">
            {soles(origen("INGRESO_ALQUILER") + origen("HORA_ADICIONAL"))}
          </p>
          <p className="text-sm text-muted-foreground">Habitaciones</p>
        </div>
        <div>
          <p className="text-3xl font-bold">{soles(origen("VENTA_TIENDA"))}</p>
          <p className="text-sm text-muted-foreground">Tienda</p>
        </div>
        <div>
          <p className="text-3xl font-bold">{reporte.cantidadTickets}</p>
          <p className="text-sm text-muted-foreground">Cobros vigentes</p>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Por método de pago">
          <TablaMontos
            columna="Método"
            total={reporte.total}
            filas={reporte.porMetodoPago.map((m) => ({
              clave: m.metodoPagoId,
              etiqueta: metodo.get(m.metodoPagoId) ?? m.metodoPagoId,
              total: m.total,
            }))}
          />
        </Tarjeta>
        <Tarjeta titulo="Por día">
          <TablaMontos
            columna="Día"
            total={reporte.total}
            filas={reporte.porDia.map((d) => ({
              clave: d.dia,
              etiqueta: d.dia,
              total: d.total,
            }))}
          />
        </Tarjeta>
      </div>
    </div>
  );
}

function Ocupacion({ reporte }: { reporte: ReporteOcupacion }) {
  const ordenadas = [...reporte.habitaciones].sort(
    (a, b) => b.alquileres - a.alquileres || b.ingresos - a.ingresos,
  );
  // "Menos usada" solo entre las que tuvieron uso; las que no tuvieron ninguno se marcan aparte.
  const usadas = ordenadas.filter((h) => h.alquileres > 0);
  const max = usadas[0]?.alquileres ?? 0;
  const min = usadas.at(-1)?.alquileres ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Alquileres que ingresaron en el periodo y no fueron anulados. De la más
        usada a la menos usada (RF-48).
      </p>
      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Habitación</TableHead>
                <TableHead className="text-right">Alquileres</TableHead>
                <TableHead className="text-right">Horas vendidas</TableHead>
                <TableHead className="text-right">Ingresos</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ordenadas.map((h) => (
                <TableRow
                  key={h.habitacionId}
                  className={h.alquileres === 0 ? "text-muted-foreground" : ""}
                >
                  <TableCell className="flex items-center gap-2">
                    {h.numero}
                    {max > min && h.alquileres === max && (
                      <Badge className="bg-emerald-600 text-white">
                        más usada
                      </Badge>
                    )}
                    {max > min && h.alquileres === min && (
                      <Badge variant="outline">menos usada</Badge>
                    )}
                    {h.alquileres === 0 && (
                      <span className="text-xs">sin uso</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">{h.alquileres}</TableCell>
                  <TableCell className="text-right">
                    {h.horasVendidas}
                  </TableCell>
                  <TableCell className="text-right">
                    {soles(h.ingresos)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                <TableCell className="text-right">
                  {ordenadas.reduce((s, h) => s + h.alquileres, 0)}
                </TableCell>
                <TableCell className="text-right">
                  {ordenadas.reduce((s, h) => s + h.horasVendidas, 0)}
                </TableCell>
                <TableCell className="text-right">
                  {soles(ordenadas.reduce((s, h) => s + h.ingresos, 0))}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
