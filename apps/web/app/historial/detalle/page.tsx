"use client";

import { Suspense, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type {
  DetalleAlquiler,
  EstadoAlquiler,
  Ticket,
  TipoHoraAdicional,
} from "@apurimeno/contracts";
import { Badge } from "@apurimeno/ui/components/badge";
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
  TableHead,
  TableHeader,
  TableRow,
} from "@apurimeno/ui/components/table";
import { cantidad, fechaHora, soles } from "@apurimeno/formato";
import { Aviso, Encabezado } from "../../../src/componentes/comunes";
import { useCarga } from "../../../src/lib/carga";
import { ORIGEN_TICKET } from "../../../src/lib/rotulos";
import { servidor } from "../../../src/lib/servidor";

const ESTADO: Record<EstadoAlquiler, string> = {
  ABIERTO: "En la habitación",
  CERRADO: "Salió",
  ANULADO: "Anulado",
};

const HORA_ADICIONAL: Record<TipoHoraAdicional, string> = {
  EXTENSION_ANTICIPADA: "Antes de vencer",
  LIQUIDACION_SOBRETIEMPO: "En sobretiempo",
};

/** Todo un alquiler del historial (decisión 34 de contracts): estancia, cliente, horas adicionales y cobros. */
export default function PaginaDetalleAlquiler() {
  return (
    <Suspense>
      <DetalleAlquilerPagina />
    </Suspense>
  );
}

function DetalleAlquilerPagina() {
  const router = useRouter();
  const id = useSearchParams().get("id") ?? "";
  const detalle = useCarga(() => servidor.detalleAlquiler(id), [id]);
  const d = detalle.datos;

  return (
    <>
      <button
        type="button"
        onClick={() => router.back()}
        className="self-start text-sm text-muted-foreground hover:text-foreground"
      >
        ← Volver
      </button>
      <Encabezado
        titulo={d === null ? "Alquiler" : `Habitación ${d.habitacionNumero}`}
        descripcion="Detalle del alquiler con su cliente y sus cobros. Datos personales: no los comparta."
      />
      {detalle.error !== null && <Aviso tipo="error">{detalle.error}</Aviso>}
      {d === null ? (
        detalle.error === null && (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        )
      ) : (
        <Contenido d={d} />
      )}
    </>
  );
}

function Dato({
  etiqueta,
  children,
}: {
  etiqueta: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function Contenido({ d }: { d: DetalleAlquiler }) {
  const { alquiler: a } = d;
  const nombre = (id: string | null) =>
    id === null ? "—" : (d.nombresUsuario[id] ?? "—");
  const cobrado = d.tickets.reduce((suma, t) => suma + t.total, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Estancia
            <Badge variant={a.estado === "ABIERTO" ? "default" : "secondary"}>
              {ESTADO[a.estado]}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-3">
            <Dato etiqueta="Ingreso">{fechaHora(a.ingresoEn)}</Dato>
            <Dato etiqueta="Registró el ingreso">{d.registradoPorNombre}</Dato>
            <Dato etiqueta="Salida programada">
              {fechaHora(a.salidaProgramadaEn)}
            </Dato>
            <Dato etiqueta="Salida real">
              {a.cerradoEn === null ? "—" : fechaHora(a.cerradoEn)}
            </Dato>
            <Dato etiqueta="Cerró">{nombre(a.cerradoPorId)}</Dato>
            <Dato etiqueta="Horas">
              {a.parametrosAplicados.horasBase} base
              {a.horasAdicionalesAlIngreso > 0 &&
                ` + ${a.horasAdicionalesAlIngreso} pagadas al ingreso`}
              {d.horasAdicionales.length > 0 &&
                ` + ${d.horasAdicionales.length} adicional${d.horasAdicionales.length === 1 ? "" : "es"}`}
            </Dato>
            <Dato etiqueta="Precio de la habitación">
              {soles(a.precioHabitacionAplicado)} (
              {a.origenPrecio === "PRECIO_ESPECIAL"
                ? "precio especial"
                : "de lista"}
              )
            </Dato>
            <Dato etiqueta="Cortesía">
              {a.cortesiaConsumida ? "Usada" : "No usada"}
            </Dato>
          </dl>
          {a.salidaSinPago && (
            <p className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
              Salió sin pagar el sobretiempo
              {a.motivoSalidaSinPago !== null && `: ${a.motivoSalidaSinPago}`}
            </p>
          )}
          {d.horasAdicionales.length > 0 && (
            <Table className="mt-3">
              <TableHeader>
                <TableRow>
                  <TableHead>Hora adicional</TableHead>
                  <TableHead>Pagada</TableHead>
                  <TableHead>Salida</TableHead>
                  <TableHead>Cajero</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.horasAdicionales.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell>{HORA_ADICIONAL[h.tipo]}</TableCell>
                    <TableCell>{fechaHora(h.creadoEn)}</TableCell>
                    <TableCell>
                      {fechaHora(h.salidaAnterior)} → {fechaHora(h.salidaNueva)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {nombre(h.creadoPorId)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cliente</CardTitle>
        </CardHeader>
        <CardContent>
          {d.cliente === null ? (
            <p className="text-sm text-muted-foreground">No se identificó.</p>
          ) : (
            <dl className="grid grid-cols-2 gap-3">
              <Dato etiqueta="Nombre">{d.cliente.nombre ?? "—"}</Dato>
              <Dato etiqueta="Documento">{d.cliente.documento ?? "—"}</Dato>
            </dl>
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Cobros de la habitación · {soles(cobrado)}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {d.tickets.length === 0 && (
            <p className="text-sm text-muted-foreground">Sin cobros.</p>
          )}
          {d.tickets.map((t) => (
            <TicketDetalle key={t.id} t={t} d={d} />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function TicketDetalle({ t, d }: { t: Ticket; d: DetalleAlquiler }) {
  const original =
    t.ticketOriginalId === null
      ? null
      : d.tickets.find((o) => o.id === t.ticketOriginalId);
  return (
    <div className="rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Ticket #{t.numero}</span>
        <span className="text-muted-foreground">
          {t.tipo === "COMPENSATORIO"
            ? `Anula el #${original?.numero ?? "?"}`
            : ORIGEN_TICKET[t.origen]}
        </span>
        {t.estado === "ANULADO" && <Badge variant="destructive">Anulado</Badge>}
        <span className="ml-auto text-muted-foreground">
          {fechaHora(t.creadoEn)} · {d.nombresUsuario[t.creadoPorId] ?? "—"}
        </span>
      </div>
      <Table className="mt-2">
        <TableBody>
          {t.lineas.map((l) => (
            <TableRow key={l.id}>
              <TableCell>{l.descripcion}</TableCell>
              <TableCell className="text-right text-muted-foreground">
                {cantidad(l.cantidad)} × {soles(l.precioUnitario)}
              </TableCell>
              <TableCell className="w-28 text-right">
                {soles(l.importe)}
              </TableCell>
            </TableRow>
          ))}
          {t.pagos.map((p) => (
            <TableRow key={p.id} className="text-muted-foreground">
              <TableCell>
                Pago: {d.nombresMetodoPago[p.metodoPagoId] ?? "—"}
                {p.referencia !== null && ` · operación ${p.referencia}`}
              </TableCell>
              <TableCell className="text-right">
                {p.montoRecibido !== null &&
                  `recibió ${soles(p.montoRecibido)} · vuelto ${soles(p.vuelto ?? 0)}`}
              </TableCell>
              <TableCell className="w-28 text-right">
                {soles(p.monto)}
              </TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableCell className="font-medium">Total</TableCell>
            <TableCell />
            <TableCell className="w-28 text-right font-medium">
              {soles(t.total)}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      {t.ajustePuntual !== null && (
        <p className="mt-2 text-sm text-muted-foreground">
          Precio ajustado de {soles(t.ajustePuntual.montoOriginal)} a{" "}
          {soles(t.ajustePuntual.montoAjustado)}
          {t.ajustePuntual.motivo !== null && `: ${t.ajustePuntual.motivo}`}
        </p>
      )}
      {t.anulacion !== null && (
        <p className="mt-2 text-sm text-muted-foreground">
          Motivo de la anulación: {t.anulacion.motivo}
          {t.anulacion.codigoAutorizacionId !== null &&
            " (con código de autorización)"}
        </p>
      )}
    </div>
  );
}
