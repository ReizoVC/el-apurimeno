"use client";

import Link from "next/link";
import type {
  EstadoAlquiler,
  FilaHistorialAlquiler,
} from "@apurimeno/contracts";
import { Badge } from "@apurimeno/ui/components/badge";
import { Button } from "@apurimeno/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@apurimeno/ui/components/table";
import { fechaHora, soles } from "@apurimeno/formato";

const ESTADO: Record<EstadoAlquiler, string> = {
  ABIERTO: "En la habitación",
  CERRADO: "Salió",
  ANULADO: "Anulado",
};

const clienteDe = (f: FilaHistorialAlquiler) =>
  f.cliente === null
    ? "Sin identificar"
    : [
        f.cliente.nombre,
        f.cliente.documento === null ? null : `doc. ${f.cliente.documento}`,
      ]
        .filter((v) => v !== null)
        .join(" · ");

/**
 * Alquileres con su cliente (decisión 32): habitación, ingreso, salida, estado, cobros y quién registró el ingreso.
 * `sinCliente` oculta la columna del cliente cuando la tabla ya es de un solo cliente.
 */
export function TablaAlquileres({
  filas,
  sinCliente = false,
}: {
  filas: readonly FilaHistorialAlquiler[];
  sinCliente?: boolean;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Habitación</TableHead>
          {!sinCliente && <TableHead>Cliente</TableHead>}
          <TableHead>Ingreso</TableHead>
          <TableHead>Salida</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Tickets</TableHead>
          <TableHead className="text-right">Cobrado</TableHead>
          <TableHead>Cajero</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {filas.map((f) => (
          <TableRow key={f.alquiler.id}>
            <TableCell className="font-medium">{f.habitacionNumero}</TableCell>
            {!sinCliente && (
              <TableCell
                className={f.cliente === null ? "text-muted-foreground" : ""}
              >
                {clienteDe(f)}
              </TableCell>
            )}
            <TableCell>{fechaHora(f.alquiler.ingresoEn)}</TableCell>
            <TableCell>
              {f.alquiler.cerradoEn === null
                ? "—"
                : fechaHora(f.alquiler.cerradoEn)}
            </TableCell>
            <TableCell>
              <Badge
                variant={
                  f.alquiler.estado === "ABIERTO" ? "default" : "secondary"
                }
              >
                {ESTADO[f.alquiler.estado]}
              </Badge>
              {f.alquiler.salidaSinPago && (
                <span className="ml-1 text-xs text-destructive">sin pago</span>
              )}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {f.tickets
                .map(
                  (t) =>
                    `#${t.numero}${t.estado === "ANULADO" ? " (anulado)" : ""}`,
                )
                .join(", ")}
            </TableCell>
            <TableCell className="text-right">
              {soles(f.tickets.reduce((suma, t) => suma + t.total, 0))}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {f.registradoPorNombre}
            </TableCell>
            <TableCell className="text-right">
              <Button variant="ghost" size="sm" asChild>
                <Link
                  href={`/administracion/alquileres/detalle?id=${f.alquiler.id}`}
                >
                  Ver
                </Link>
              </Button>
            </TableCell>
          </TableRow>
        ))}
        {filas.length === 0 && (
          <TableRow>
            <TableCell
              colSpan={sinCliente ? 8 : 9}
              className="text-muted-foreground"
            >
              No hay alquileres con este filtro.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
