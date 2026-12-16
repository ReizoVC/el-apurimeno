"use client";

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type {
  DetalleCierre,
  RegistroTurno,
  Ticket,
  Turno,
} from "@apurimeno/contracts";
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
  TableHead,
  TableHeader,
  TableRow,
} from "@apurimeno/ui/components/table";
import {
  cantidad,
  diaLargo,
  diaLima,
  diaYHora,
  hora12,
  soles,
} from "@apurimeno/formato";
import { Aviso, Encabezado } from "../../../src/componentes/comunes";
import { EstadoCaja } from "../../../src/componentes/EstadoCaja";
import { ForzarCierre } from "../../../src/componentes/ForzarCierre";
import { tienePermiso, useSesion } from "../../../src/componentes/Shell";
import { Metrica } from "../../../src/componentes/resumen";
import { useCarga } from "../../../src/lib/carga";
import { servidor } from "../../../src/lib/servidor";

/** Todo lo que pasó en un turno (decisión 47 de contracts): su cierre, sus cobros y sus movimientos de caja. */
export default function PaginaRegistroTurno() {
  return (
    <Suspense>
      <Registro />
    </Suspense>
  );
}

function horario(turno: Turno): string {
  const dia = diaLima(turno.abiertoEn);
  const largo = diaLargo(dia);
  const inicio = `${largo.charAt(0).toUpperCase()}${largo.slice(1)}`;
  if (turno.cerradoEn === null)
    return `${inicio}, desde las ${hora12(turno.abiertoEn)}`;
  const fin =
    diaLima(turno.cerradoEn) === dia
      ? hora12(turno.cerradoEn)
      : diaYHora(turno.cerradoEn);
  return `${inicio}, de ${hora12(turno.abiertoEn)} a ${fin}`;
}

function Registro() {
  const parametros = useSearchParams();
  const sesion = useSesion();
  const id = parametros.get("id") ?? "";
  const desde = parametros.get("desde");
  const hasta = parametros.get("hasta");
  const datos = useCarga(() => servidor.registroTurno(id), [id]);
  const [cerrando, setCerrando] = useState(false);
  const r = datos.datos;
  const turno = r?.resumen.turno;
  const abierto = turno?.estado === "ABIERTO";
  const propio = turno?.usuarioId === sesion.usuario.id;

  return (
    <>
      <Link
        href={
          desde === null || hasta === null
            ? "/turnos"
            : `/turnos?${new URLSearchParams({ desde, hasta }).toString()}`
        }
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← Turnos
      </Link>
      <Encabezado
        titulo={r === null ? "Turno" : `Turno de ${r.resumen.cajeroNombre}`}
        descripcion={turno === undefined ? undefined : horario(turno)}
      >
        {abierto &&
          !propio &&
          !cerrando &&
          tienePermiso(sesion, "shifts.force_close") && (
            <Button variant="outline" onClick={() => setCerrando(true)}>
              Forzar cierre
            </Button>
          )}
      </Encabezado>
      {datos.error !== null && <Aviso tipo="error">{datos.error}</Aviso>}
      {r === null && datos.error === null && (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      )}
      {cerrando && abierto && r !== null && (
        <ForzarCierre
          turno={r.resumen.turno}
          cajero={r.resumen.cajeroNombre}
          onCancelar={() => setCerrando(false)}
          onCerrado={() => {
            setCerrando(false);
            void datos.recargar();
          }}
        />
      )}
      {r !== null && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metrica rotulo="Vendido" valor={soles(r.resumen.vendido)} />
            <Metrica
              rotulo="Habitaciones"
              valor={String(r.resumen.habitaciones)}
            />
            <Metrica rotulo="Productos" valor={String(r.resumen.productos)} />
            <Metrica
              rotulo="Anulaciones"
              valor={String(r.resumen.anulaciones)}
            />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <CierreCaja r={r} />
            <Ademas r={r} />
          </div>
          <Cobros r={r} />
        </>
      )}
    </>
  );
}

function Fila({ etiqueta, valor }: { etiqueta: ReactNode; valor: number }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{etiqueta}</span>
      <span className="shrink-0 font-medium tabular-nums">{soles(valor)}</span>
    </div>
  );
}

/** Lo cobrado y lo devuelto por método, una línea cada uno. */
function Metodos({ metodos }: { metodos: DetalleCierre["porMetodoPago"] }) {
  return metodos.map((m) => (
    <div key={m.metodoPagoId} className="contents">
      <Fila etiqueta={`Cobrado en ${m.nombre}`} valor={m.cobrado} />
      {m.devuelto > 0 && (
        <Fila etiqueta={`Devuelto en ${m.nombre}`} valor={-m.devuelto} />
      )}
    </div>
  ));
}

function CierreCaja({ r }: { r: RegistroTurno }) {
  const { turno, cerradoPorNombre } = r.resumen;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Cierre de caja</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <Fila etiqueta="Efectivo al abrir" valor={turno.efectivoInicial} />
        {r.cierre === null ? (
          <p className="text-muted-foreground">
            La caja sigue abierta. El resto se ve cuando la cierren.
          </p>
        ) : (
          <>
            <Metodos
              metodos={r.cierre.porMetodoPago.filter((m) => m.afectaCaja)}
            />
            {r.cierre.ingresosManuales > 0 && (
              <Fila
                etiqueta="Dinero que se agregó"
                valor={r.cierre.ingresosManuales}
              />
            )}
            {r.cierre.retirosManuales > 0 && (
              <Fila
                etiqueta="Dinero que se retiró"
                valor={-r.cierre.retirosManuales}
              />
            )}
            <div className="mt-1 flex flex-col gap-2 border-t pt-3">
              <Fila
                etiqueta="Debería haber"
                valor={turno.efectivoEsperado ?? 0}
              />
              {turno.efectivoContado !== null && (
                <Fila etiqueta="Dinero contado" valor={turno.efectivoContado} />
              )}
            </div>
            <div className="mt-1 border-t pt-3 text-xl">
              <EstadoCaja turno={turno} />
            </div>
            {turno.cierreForzado && (
              <p className="text-muted-foreground">
                La caja la cerró {cerradoPorNombre ?? "otro usuario"}, no el
                cajero.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Ademas({ r }: { r: RegistroTurno }) {
  const { turno } = r.resumen;
  const otros = r.cierre?.porMetodoPago.filter((m) => !m.afectaCaja) ?? [];
  const devuelto = r.cierre?.devuelto ?? 0;
  const vacio =
    otros.length === 0 &&
    devuelto === 0 &&
    r.movimientos.length === 0 &&
    turno.comentarioCierre === null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Además</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {vacio && (
          <p className="text-muted-foreground">
            {turno.estado === "ABIERTO"
              ? "Los totales por Yape y otros medios salen al cerrar la caja."
              : "Nada más en este turno."}
          </p>
        )}
        <Metodos metodos={otros} />
        {devuelto > 0 && (
          <Fila etiqueta="Total devuelto por anulaciones" valor={devuelto} />
        )}
        {r.movimientos.length > 0 && (
          <div className="mt-1 flex flex-col gap-2 border-t pt-3">
            <p className="text-muted-foreground">
              Dinero que se agregó o retiró de la caja
            </p>
            {r.movimientos.map((m) => (
              <Fila
                key={m.id}
                etiqueta={`${hora12(m.creadoEn)} · ${m.motivo}`}
                valor={m.tipo === "INGRESO" ? m.monto : -m.monto}
              />
            ))}
          </div>
        )}
        {turno.comentarioCierre !== null && (
          <div className="mt-1 border-t pt-3">
            <p className="text-muted-foreground">Comentario del cierre</p>
            <p>{turno.comentarioCierre}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface FilaCobro {
  clave: string;
  cuando: string;
  que: string;
  detalle: string;
  pago: string;
  monto: number;
  /** Nota en rojo: por qué se anuló. */
  anulado?: string;
  /** No suma en lo vendido: cobro anulado o ingreso sin pagar. */
  noCuenta: boolean;
  tachado: boolean;
}

const DEUDA = {
  PENDIENTE: "Todavía debe",
  COBRADA: "Pagó después",
  ANULADA: "Deuda anulada",
} as const;

function filasDeCobros(r: RegistroTurno): FilaCobro[] {
  const ids = new Set(r.tickets.map((t) => t.id));
  const motivos = new Map<string, string>();
  for (const t of [...r.tickets, ...r.anulacionesPosteriores]) {
    if (t.ticketOriginalId !== null)
      motivos.set(t.ticketOriginalId, t.anulacion?.motivo ?? "");
  }

  const que = (t: Ticket) => {
    if (t.origen === "VENTA_TIENDA") {
      const numero = r.numerosHabitacion[t.habitacionReferenciaId ?? ""];
      return numero === undefined ? "Tienda" : `Tienda, habitación ${numero}`;
    }
    const numero = r.alquileres[t.alquilerId ?? ""]?.habitacionNumero ?? "?";
    return t.origen === "HORA_ADICIONAL"
      ? `Hora extra, habitación ${numero}`
      : `Habitación ${numero}`;
  };
  const detalle = (t: Ticket) =>
    t.origen === "VENTA_TIENDA"
      ? t.lineas
          .filter((l) => l.tipo === "PRODUCTO")
          .map((l) => `${cantidad(l.cantidad)} ${l.descripcion}`)
          .join(", ")
      : (r.alquileres[t.alquilerId ?? ""]?.clienteNombre ?? "");

  const cobros = r.tickets
    // La devolución de un cobro de este mismo turno ya se ve en el cobro, marcado como anulado.
    .filter((t) => t.ticketOriginalId === null || !ids.has(t.ticketOriginalId))
    .map((t): FilaCobro => {
      const devolucion = t.tipo === "COMPENSATORIO";
      const anulado = t.estado === "ANULADO";
      return {
        clave: t.id,
        cuando: t.creadoEn,
        que: devolucion ? `Devolución: ${que(t)}` : que(t),
        detalle: detalle(t),
        pago: [
          ...new Set(
            t.pagos.map((p) => r.nombresMetodoPago[p.metodoPagoId] ?? "—"),
          ),
        ].join(" y "),
        monto: t.total,
        anulado: devolucion
          ? `Cobro de otro turno: ${t.anulacion?.motivo ?? ""}`
          : anulado
            ? `Anulado: ${motivos.get(t.id) ?? ""}`
            : undefined,
        noCuenta: anulado || devolucion,
        tachado: anulado,
      };
    });
  const sinCobrar = r.sinCobrar.map((d): FilaCobro => {
    const alquiler = r.alquileres[d.alquilerId];
    return {
      clave: `deuda-${d.alquilerId}`,
      cuando: d.registradaEn,
      que: `Habitación ${alquiler?.habitacionNumero ?? "?"}, entró sin pagar`,
      detalle: alquiler?.clienteNombre ?? "",
      pago: DEUDA[d.estado],
      monto: d.monto,
      noCuenta: true,
      tachado: d.estado === "ANULADA",
    };
  });
  return [...cobros, ...sinCobrar].sort((a, b) =>
    a.cuando.localeCompare(b.cuando),
  );
}

function Cobros({ r }: { r: RegistroTurno }) {
  const filas = filasDeCobros(r);
  const dia = diaLima(r.resumen.turno.abiertoEn);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Todo lo que cobró</CardTitle>
        {filas.some((f) => f.noCuenta) && (
          <p className="text-sm text-muted-foreground">
            Lo que está en gris no suma en lo vendido.
          </p>
        )}
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Hora</TableHead>
              <TableHead>Qué</TableHead>
              <TableHead>Cliente o productos</TableHead>
              <TableHead>Pago</TableHead>
              <TableHead className="text-right">Monto</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map((f) => (
              <TableRow
                key={f.clave}
                className={f.noCuenta ? "text-muted-foreground" : ""}
              >
                <TableCell className="whitespace-nowrap">
                  {diaLima(f.cuando) === dia
                    ? hora12(f.cuando)
                    : diaYHora(f.cuando)}
                </TableCell>
                <TableCell>{f.que}</TableCell>
                <TableCell>
                  {f.detalle}
                  {f.anulado !== undefined && (
                    <span className="block text-destructive">{f.anulado}</span>
                  )}
                </TableCell>
                <TableCell>{f.pago}</TableCell>
                <TableCell
                  className={`whitespace-nowrap text-right tabular-nums ${f.tachado ? "line-through" : ""}`}
                >
                  {soles(f.monto)}
                </TableCell>
              </TableRow>
            ))}
            {filas.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Todavía no hay cobros en este turno.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
