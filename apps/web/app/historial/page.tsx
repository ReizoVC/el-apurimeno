"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type {
  AnuladoHistorial,
  Cliente,
  CobroHistorial,
  FilaHistorial,
  Historial,
} from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@apurimeno/ui/components/card";
import { Input } from "@apurimeno/ui/components/input";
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
  diaCorto,
  diaLargo,
  diaLima,
  diaYHora,
  hora12,
  periodoDeDias,
  soles,
  sumarDias,
} from "@apurimeno/formato";
import {
  Aviso,
  CLASE_SELECT,
  Campo,
  Encabezado,
} from "../../src/componentes/comunes";
import {
  ElegirFechas,
  atajos,
  hoyLima,
  type Dias,
} from "../../src/componentes/Periodo";
import { Metrica } from "../../src/componentes/resumen";
import { useCarga } from "../../src/lib/carga";
import { servidor } from "../../src/lib/servidor";

/** Todo lo que pasó con una habitación o un cliente, y los cobros anulados (decisión 48 de contracts). */
export default function PaginaHistorial() {
  return (
    <Suspense>
      <HistorialPagina />
    </Suspense>
  );
}

const VISTAS = [
  ["todo", "Todo"],
  ["habitaciones", "Habitaciones"],
  ["tienda", "Tienda"],
  ["anulados", "Anulados"],
] as const;
type Vista = (typeof VISTAS)[number][0];

const PATRON_DIA = /^\d{4}-\d{2}-\d{2}$/;
/** Filas que se dibujan por vez. Los totales siempre son de todas. */
const FILAS_POR_VEZ = 100;

/** "del 9 al 15 de diciembre". */
function rango({ desde, hasta }: Dias): string {
  const largo = (dia: string) => diaLargo(dia).split(" ").slice(1).join(" ");
  if (desde === hasta) return diaLargo(desde);
  const inicio =
    desde.slice(0, 7) === hasta.slice(0, 7)
      ? String(Number(desde.slice(8)))
      : largo(desde);
  return `del ${inicio} al ${largo(hasta)}`;
}

const contar = (n: number, uno: string, varios: string) =>
  `${n} ${n === 1 ? uno : varios}`;

function HistorialPagina() {
  const router = useRouter();
  const parametros = useSearchParams();
  // Los filtros van en la dirección: al volver del detalle de un alquiler se conservan.
  const habitacionId = parametros.get("habitacion") ?? "";
  const clienteId = parametros.get("cliente") ?? "";
  const vista =
    VISTAS.find(([id]) => id === parametros.get("ver"))?.[0] ?? "todo";
  const hoy = hoyLima();
  const desdeUrl = parametros.get("desde") ?? "";
  const hastaUrl = parametros.get("hasta") ?? "";
  const enUrl =
    PATRON_DIA.test(desdeUrl) &&
    PATRON_DIA.test(hastaUrl) &&
    desdeUrl <= hastaUrl;
  const desde = enUrl ? desdeUrl : sumarDias(hoy, -6);
  const hasta = enUrl ? hastaUrl : hoy;

  const periodos = atajos();
  const atajo = periodos.find(
    (a) => a.dias.desde === desde && a.dias.hasta === hasta,
  )?.etiqueta;
  const [eligiendo, setEligiendo] = useState(atajo === undefined);
  const [clienteElegido, setClienteElegido] = useState<string | null>(null);
  const habitaciones = useCarga(() => servidor.habitaciones(), []);
  const datos = useCarga(
    () =>
      servidor.historial({
        ...periodoDeDias(desde, hasta),
        habitacionId: habitacionId === "" ? undefined : habitacionId,
        clienteId: clienteId === "" ? undefined : clienteId,
      }),
    [desde, hasta, habitacionId, clienteId],
  );

  const cambiar = (cambios: Record<string, string>) => {
    const nuevos = new URLSearchParams(parametros.toString());
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor === "") nuevos.delete(clave);
      else nuevos.set(clave, valor);
    }
    router.replace(`/historial?${nuevos.toString()}`);
  };

  const h = datos.datos;
  const numero = habitaciones.datos?.find((x) => x.id === habitacionId)?.numero;
  const nombreCliente =
    clienteElegido ??
    h?.filas.find((f) => f.cliente?.id === clienteId)?.cliente?.nombre ??
    "Cliente elegido";
  const titulo = [
    habitacionId === "" ? null : `Habitación ${numero ?? "…"}`,
    clienteId === "" ? null : nombreCliente,
    rango({ desde, hasta }),
  ]
    .filter((x) => x !== null)
    .join(", ");

  return (
    <>
      <Encabezado
        titulo="Historial"
        descripcion={
          vista === "anulados"
            ? "Cobros anulados"
            : "Todo lo que pasó con una habitación o un cliente"
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta="Habitación">
          <select
            className={CLASE_SELECT}
            value={habitacionId}
            onChange={(e) => cambiar({ habitacion: e.target.value })}
          >
            <option value="">Todas</option>
            {habitaciones.datos?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.numero}
              </option>
            ))}
          </select>
        </Campo>
        <FiltroCliente
          elegido={clienteId === "" ? null : nombreCliente}
          onCambio={(c) => {
            setClienteElegido(
              c === null ? null : (c.nombre ?? c.documento ?? "Sin nombre"),
            );
            cambiar({ cliente: c?.id ?? "" });
          }}
        />
        <Campo etiqueta="Fechas">
          <select
            className={CLASE_SELECT}
            value={eligiendo ? "" : atajo}
            onChange={(e) => {
              const dias = periodos.find(
                (a) => a.etiqueta === e.target.value,
              )?.dias;
              setEligiendo(dias === undefined);
              if (dias !== undefined) cambiar({ ...dias });
            }}
          >
            {periodos.map((a) => (
              <option key={a.etiqueta}>{a.etiqueta}</option>
            ))}
            <option value="">Elegir fechas</option>
          </select>
        </Campo>
      </div>
      {eligiendo && (
        <ElegirFechas
          valor={{ desde, hasta }}
          onCambio={(dias) => cambiar({ ...dias })}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {VISTAS.map(([id, etiqueta]) => (
          <Button
            key={id}
            variant={vista === id ? "default" : "outline"}
            aria-pressed={vista === id}
            onClick={() => cambiar({ ver: id === "todo" ? "" : id })}
          >
            {etiqueta}
          </Button>
        ))}
      </div>
      {datos.error !== null && <Aviso tipo="error">{datos.error}</Aviso>}
      {habitaciones.error !== null && (
        <Aviso tipo="error">{habitaciones.error}</Aviso>
      )}
      <h2 className="text-lg font-semibold">
        {titulo.charAt(0).toUpperCase() + titulo.slice(1)}
      </h2>
      {h === null ? (
        datos.error === null && (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        )
      ) : vista === "anulados" ? (
        <Anulados h={h} />
      ) : (
        <Movimientos
          key={`${vista}${desde}${hasta}${habitacionId}${clienteId}`}
          h={h}
          vista={vista}
          deUnCliente={clienteId !== ""}
        />
      )}
    </>
  );
}

/** Busca por nombre o documento, igual que Clientes y precios. */
function FiltroCliente({
  elegido,
  onCambio,
}: {
  elegido: string | null;
  onCambio: (cliente: Cliente | null) => void;
}) {
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setQ(texto.trim()), 250);
    return () => window.clearTimeout(id);
  }, [texto]);
  const resultados = useCarga(
    () => (q === "" ? Promise.resolve([]) : servidor.buscarClientes(q)),
    [q],
  );
  if (elegido !== null)
    return (
      <div className="flex flex-col gap-1.5 text-sm font-medium">
        Cliente
        <Button
          variant="outline"
          aria-label={`Quitar el filtro de ${elegido}`}
          onClick={() => onCambio(null)}
        >
          {elegido} ✕
        </Button>
      </div>
    );
  return (
    <div className="relative">
      <Campo etiqueta="Cliente">
        <Input
          className="w-56"
          placeholder="Todos. Escriba para buscar"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </Campo>
      {q !== "" && resultados.datos !== null && (
        <ul className="absolute z-10 mt-1 max-h-64 w-72 divide-y overflow-auto rounded-md border bg-background text-sm shadow-md">
          {resultados.datos.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted"
                onClick={() => {
                  setTexto("");
                  setQ("");
                  onCambio(c);
                }}
              >
                {[c.nombre, c.documento].filter((v) => v !== null).join(" · ")}
              </button>
            </li>
          ))}
          {resultados.datos.length === 0 && (
            <li className="px-3 py-2 text-muted-foreground">Sin resultados.</li>
          )}
        </ul>
      )}
    </div>
  );
}

function queEs(c: CobroHistorial): string {
  if (c.origen === "VENTA_TIENDA")
    return c.productos
      .map((p) => `${cantidad(p.cantidad)} ${p.descripcion}`)
      .join(", ");
  const horas = contar(c.horas, "hora extra", "horas extra");
  if (c.origen === "HORA_ADICIONAL") return horas;
  return c.horas === 0 ? "Habitación" : `Habitación y ${horas}`;
}

function horario(f: FilaHistorial): string {
  if (f.alquiler === null) return hora12(f.cuando);
  const salida = f.alquiler.cerradoEn;
  if (salida === null) return `Desde las ${hora12(f.cuando)}`;
  const masDeUnDia = Date.parse(salida) - Date.parse(f.cuando) >= 86_400_000;
  return `${hora12(f.cuando)} a ${masDeUnDia ? diaYHora(salida) : hora12(salida)}`;
}

function Movimientos({
  h,
  vista,
  deUnCliente,
}: {
  h: Historial;
  vista: Exclude<Vista, "anulados">;
  deUnCliente: boolean;
}) {
  const [limite, setLimite] = useState(FILAS_POR_VEZ);
  const { resumen } = h;
  const deVista = (c: CobroHistorial) =>
    vista === "todo" || (c.origen === "VENTA_TIENDA") === (vista === "tienda");
  const filas = h.filas.filter((f) =>
    vista === "todo"
      ? true
      : vista === "habitaciones"
        ? f.alquiler !== null
        : f.cobros.some(deVista),
  );
  const total = (f: FilaHistorial) =>
    vista === "tienda"
      ? f.totalTienda
      : vista === "habitaciones"
        ? f.totalHabitacion
        : f.totalHabitacion + f.totalTienda;

  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        {vista === "tienda" ? (
          <>
            <Metrica rotulo="Ingresó" valor={soles(resumen.tienda)} />
            <Metrica
              rotulo="Se vendió"
              valor={contar(resumen.ventasTienda, "vez", "veces")}
            />
          </>
        ) : (
          <>
            <Metrica
              rotulo="Ingresó"
              valor={soles(
                vista === "habitaciones"
                  ? resumen.habitaciones
                  : resumen.habitaciones + resumen.tienda,
              )}
              detalle={
                vista === "todo" ? (
                  <>
                    Habitaciones: {soles(resumen.habitaciones)}
                    <br />
                    Tienda: {soles(resumen.tienda)}
                  </>
                ) : undefined
              }
            />
            <Metrica
              rotulo="Se alquiló"
              valor={contar(resumen.alquileres, "vez", "veces")}
            />
            {!deUnCliente && (
              <Metrica
                rotulo="Estuvieron"
                valor={contar(resumen.clientes, "cliente", "clientes")}
                detalle={
                  resumen.masFrecuente === null
                    ? undefined
                    : `${resumen.masFrecuente.nombre} vino ${resumen.masFrecuente.veces} veces`
                }
              />
            )}
          </>
        )}
      </div>
      <Card>
        <CardContent className="pt-4">
          <p className="pb-2 text-sm text-muted-foreground">
            Cada alquiler sale en el día en que entró el cliente, con todo lo
            que pagó.
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Día</TableHead>
                <TableHead>Habitación</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Horario</TableHead>
                <TableHead>Qué pagó</TableHead>
                <TableHead>Pago</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.slice(0, limite).map((f) => {
                const cobros = f.cobros.filter(deVista);
                const debe = vista === "tienda" ? 0 : (f.alquiler?.debe ?? 0);
                return (
                  <TableRow key={f.alquiler?.id ?? f.cobros[0]?.ticketId}>
                    <TableCell className="whitespace-nowrap">
                      {diaCorto(diaLima(f.cuando))}
                    </TableCell>
                    <TableCell>{f.habitacionNumero ?? "Tienda"}</TableCell>
                    <TableCell
                      className={
                        f.cliente === null
                          ? "text-muted-foreground"
                          : "font-medium"
                      }
                    >
                      {f.cliente?.nombre ?? "Sin cliente"}
                    </TableCell>
                    <TableCell>{horario(f)}</TableCell>
                    <TableCell>
                      {cobros.map((c) => (
                        <span key={c.ticketId} className="block">
                          {queEs(c)} {soles(c.monto)}
                        </span>
                      ))}
                      {debe > 0 && (
                        <span className="block font-medium text-destructive">
                          Debe la habitación: {soles(debe)}
                        </span>
                      )}
                      {/* Sin cobro de la habitación y sin deuda pendiente: un administrador anuló la deuda. */}
                      {vista !== "tienda" &&
                        f.alquiler?.debe === 0 &&
                        !cobros.some(
                          (c) => c.origen === "INGRESO_ALQUILER",
                        ) && (
                          <span className="block text-muted-foreground">
                            No pagó la habitación, se anuló la deuda
                          </span>
                        )}
                      {f.alquiler?.salidaSinPago && (
                        <span className="block text-destructive">
                          Salió sin pagar el tiempo de más
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {[...new Set(cobros.flatMap((c) => c.metodosPago))].join(
                        " y ",
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">
                      {soles(total(f))}
                    </TableCell>
                    <TableCell className="text-right">
                      {f.alquiler !== null && (
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/historial/detalle?id=${f.alquiler.id}`}>
                            Ver
                          </Link>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {filas.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-muted-foreground">
                    No hay nada en esas fechas con este filtro.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {filas.length > limite && (
            <Button
              variant="outline"
              className="mt-3"
              onClick={() => setLimite(limite + FILAS_POR_VEZ)}
            >
              Ver más ({filas.length - limite} restantes)
            </Button>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function Anulados({ h }: { h: Historial }) {
  const { cantidad: n, monto, porTrabajador } = h.resumenAnulados;
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Metrica
          rotulo="Anulados"
          valor={
            n === 0
              ? "Ninguno"
              : `${contar(n, "cobro", "cobros")}, ${soles(monto)}`
          }
        />
        {n > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Por trabajador</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              {porTrabajador.map((t) => (
                <div key={t.nombre} className="grid grid-cols-3 gap-3">
                  <span>{t.nombre}</span>
                  <span className="text-center text-muted-foreground">
                    {contar(t.cantidad, "anulado", "anulados")}
                  </span>
                  <span className="text-right font-medium tabular-nums">
                    {soles(t.monto)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
      {h.anulados.map((a) => (
        <TarjetaAnulado key={a.cobro.ticketId} a={a} />
      ))}
    </>
  );
}

function TarjetaAnulado({ a }: { a: AnuladoHistorial }) {
  const { cobro } = a;
  const habitacion =
    a.habitacionNumero === null ? "" : `Habitación ${a.habitacionNumero}`;
  const titulo =
    cobro.origen === "VENTA_TIENDA"
      ? `Tienda: ${queEs(cobro)}`
      : cobro.origen === "HORA_ADICIONAL"
        ? `${habitacion}: ${queEs(cobro)}`
        : habitacion;
  const otroDia = diaLima(a.cobradoEn) !== diaLima(a.anuladoEn);
  return (
    <Card>
      <CardContent className="flex justify-between gap-4 p-5 text-sm">
        <div className="flex flex-col gap-2">
          <div>
            <h3 className="text-base font-semibold">{titulo}</h3>
            <p className="text-muted-foreground">
              {diaYHora(a.anuladoEn)}
              {otroDia && ` (se cobró el ${diaYHora(a.cobradoEn)})`}
            </p>
          </div>
          <p className="text-base">{a.motivo}</p>
          <p className="text-muted-foreground">
            {[
              cobro.origen === "VENTA_TIENDA" && habitacion !== ""
                ? habitacion
                : null,
              `Cliente: ${a.clienteNombre ?? "Sin cliente"}`,
              `Lo anuló: ${a.anuladoPorNombre}`,
              a.autorizadoPorNombre === null
                ? null
                : `Lo autorizó: ${a.autorizadoPorNombre}`,
            ]
              .filter((x) => x !== null)
              .join(" · ")}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xl font-bold tabular-nums">{soles(cobro.monto)}</p>
          <p className="text-muted-foreground">
            {cobro.metodosPago.join(" y ")}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
