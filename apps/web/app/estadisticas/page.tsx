"use client";

import { useState } from "react";
import type { Estadisticas } from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@apurimeno/ui/components/card";
import {
  diaLargo,
  nombreMes,
  periodoDeDias,
  soles,
  sumarDias,
  ultimoDelMes,
} from "@apurimeno/formato";
import {
  Aviso,
  CLASE_SELECT,
  Campo,
  Encabezado,
} from "../../src/componentes/comunes";
import {
  ElegirFechas,
  hoyLima,
  rangoDeDias,
  type Dias,
} from "../../src/componentes/Periodo";
import { Barras, Metrica } from "../../src/componentes/resumen";
import { useCarga } from "../../src/lib/carga";
import { servidor } from "../../src/lib/servidor";

const MODOS = [
  ["semana", "Semana"],
  ["mes", "Mes"],
  ["comparar", "Comparar dos meses"],
  ["fechas", "Elegir fechas"],
] as const;
type Modo = (typeof MODOS)[number][0];

const ROTULO_DIA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const NOMBRE_DIA = [
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
  "domingo",
];
const FILAS_CORTAS = 5;

const mayuscula = (texto: string) =>
  texto.charAt(0).toUpperCase() + texto.slice(1);
const contar = (n: number, uno: string, varios: string) =>
  `${n} ${n === 1 ? uno : varios}`;
const mesAnterior = (mes: string) => sumarDias(`${mes}-01`, -1).slice(0, 7);

/** Un mes hasta `corte` (número de día). Sin corte, completo. */
function diasDelMes(mes: string, corte: number | null): Dias {
  const fin = ultimoDelMes(`${mes}-01`);
  return {
    desde: `${mes}-01`,
    hasta:
      corte === null || corte >= Number(fin.slice(8))
        ? fin
        : `${mes}-${String(corte).padStart(2, "0")}`,
  };
}

/** "Diciembre, del 1 al 15", o "Noviembre" si va completo. */
function rotuloMes({ desde, hasta }: Dias, anio: string): string {
  const mes = `${mayuscula(nombreMes(desde))}${desde.startsWith(anio) ? "" : ` ${desde.slice(0, 4)}`}`;
  if (hasta === ultimoDelMes(desde)) return mes;
  return hasta === desde
    ? `${mes}, día 1`
    : `${mes}, del 1 al ${Number(hasta.slice(8))}`;
}

interface Periodo {
  dias: Dias;
  /** Para las tarjetas: "Diciembre, del 1 al 15". */
  rotulo: string;
  /** Para la leyenda y los títulos: "diciembre". */
  corto: string;
}

/**
 * Cuándo se vende más y si vamos mejor que antes (decisión 49 de contracts). Reemplaza a Reportes. Solo se piden días
 * terminados: hoy a medias siempre parecería el peor.
 */
export default function PaginaEstadisticas() {
  const ayer = sumarDias(hoyLima(), -1);
  const mesActual = ayer.slice(0, 7);
  const anio = ayer.slice(0, 4);
  const [modo, setModo] = useState<Modo>("semana");
  const [mes, setMes] = useState(mesActual);
  const [primerMes, setPrimerMes] = useState(mesAnterior(mesActual));
  const [segundoMes, setSegundoMes] = useState(mesActual);
  const [fechas, setFechas] = useState<Dias>({
    desde: `${mesActual}-01`,
    hasta: ayer,
  });

  const deMes = (m: string, corte: number | null): Periodo => {
    const dias = diasDelMes(m, corte);
    return {
      dias,
      rotulo: rotuloMes(dias, anio),
      corto: `${nombreMes(m)}${m.startsWith(anio) ? "" : ` ${m.slice(0, 4)}`}`,
    };
  };
  const deFechas = (dias: Dias, corto: string): Periodo => ({
    dias,
    rotulo: mayuscula(rangoDeDias(dias)),
    corto,
  });
  const diaAyer = Number(ayer.slice(8));

  let actual: Periodo;
  let previo: Periodo | null = null;
  if (modo === "semana") {
    actual = deFechas(
      { desde: sumarDias(ayer, -6), hasta: ayer },
      "estos 7 días",
    );
    previo = deFechas(
      { desde: sumarDias(ayer, -13), hasta: sumarDias(ayer, -7) },
      "los 7 días de antes",
    );
  } else if (modo === "mes") {
    actual = deMes(mes, mes === mesActual ? diaAyer : null);
  } else if (modo === "comparar") {
    // Con un mes sin terminar se comparan los mismos días de los dos; si no, siempre parecería peor.
    const corte =
      (primerMes === mesActual || segundoMes === mesActual) &&
      ayer !== ultimoDelMes(ayer)
        ? diaAyer
        : null;
    actual = deMes(segundoMes, corte);
    previo = deMes(primerMes, corte);
  } else {
    actual = deFechas(fechas, "estas fechas");
  }

  const pedir = ({ desde, hasta }: Dias) =>
    servidor.estadisticas(periodoDeDias(desde, hasta));
  const datos = useCarga(async () => {
    const [a, b] = await Promise.all([
      pedir(actual.dias),
      previo === null ? null : pedir(previo.dias),
    ]);
    return { a, b, actual, previo };
  }, [
    actual.dias.desde,
    actual.dias.hasta,
    previo?.dias.desde,
    previo?.dias.hasta,
  ]);
  const d = datos.datos;

  // Los meses con datos, y siempre el actual y el anterior, que es lo que se compara al abrir.
  const meses = [mesActual, mesAnterior(mesActual)];
  const primero = d?.a.primerDia?.slice(0, 7) ?? mesActual;
  while ((meses.at(-1) ?? "") > primero)
    meses.push(mesAnterior(meses.at(-1) ?? mesActual));
  const selectorMes = (
    etiqueta: string,
    valor: string,
    cambiar: (m: string) => void,
  ) => (
    <Campo etiqueta={etiqueta}>
      <select
        className={CLASE_SELECT}
        value={valor}
        onChange={(e) => cambiar(e.target.value)}
      >
        {meses.map((m) => (
          <option key={m} value={m}>
            {mayuscula(nombreMes(m))} {m.slice(0, 4)}
          </option>
        ))}
      </select>
    </Campo>
  );

  return (
    <>
      <Encabezado
        titulo="Estadísticas"
        descripcion="Cuándo se vende más y si vamos mejor que antes"
      />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="flex flex-wrap gap-2">
          {MODOS.map(([id, etiqueta]) => (
            <Button
              key={id}
              variant={modo === id ? "default" : "outline"}
              aria-pressed={modo === id}
              onClick={() => setModo(id)}
            >
              {etiqueta}
            </Button>
          ))}
        </div>
        {modo === "mes" && selectorMes("Mes", mes, setMes)}
        {modo === "comparar" && (
          <div className="flex gap-3">
            {selectorMes("Primer mes", primerMes, setPrimerMes)}
            {selectorMes("Segundo mes", segundoMes, setSegundoMes)}
          </div>
        )}
        {modo === "fechas" && (
          <ElegirFechas valor={fechas} onCambio={setFechas} />
        )}
      </div>
      {datos.error !== null && <Aviso tipo="error">{datos.error}</Aviso>}
      {d === null ? (
        datos.error === null && (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        )
      ) : (
        <Contenido a={d.a} b={d.b} actual={d.actual} previo={d.previo} />
      )}
    </>
  );
}

function Contenido({
  a,
  b,
  actual,
  previo,
}: {
  a: Estadisticas;
  b: Estadisticas | null;
  actual: Periodo;
  previo: Periodo | null;
}) {
  const desde = previo === null ? actual.dias.desde : previo.dias.desde;
  const primerInicio = actual.dias.desde < desde ? actual.dias.desde : desde;
  const faltanDatos = a.primerDia !== null && primerInicio < a.primerDia;
  if (a.desde === null && (b === null || b.desde === null))
    return (
      <p className="text-sm text-muted-foreground">
        Todavía no hay días terminados con datos en esas fechas.
      </p>
    );
  const partes = (e: Estadisticas) => (
    <>
      Habitaciones: {soles(e.habitaciones)}
      <br />
      Tienda: {soles(e.tienda)}
    </>
  );
  const mayor = Math.max(...a.porDiaSemana.map((m) => m ?? 0));
  const mejores = NOMBRE_DIA.filter((_, i) => a.porDiaSemana[i] === mayor);

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Solo cuentan los días terminados, así que lo de hoy entra mañana.
        {faltanDatos &&
          a.primerDia !== null &&
          ` El sistema tiene datos desde el ${diaLargo(a.primerDia)}; antes de ese día no hay ventas registradas.`}
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        {b === null || previo === null ? (
          <>
            <Metrica rotulo={actual.rotulo} valor={soles(a.total)} />
            <Metrica rotulo="Habitaciones" valor={soles(a.habitaciones)} />
            <Metrica rotulo="Tienda" valor={soles(a.tienda)} />
          </>
        ) : (
          <>
            <Metrica
              rotulo={previo.rotulo}
              valor={soles(b.total)}
              detalle={partes(b)}
            />
            <Metrica
              rotulo={actual.rotulo}
              valor={soles(a.total)}
              detalle={partes(a)}
            />
            <Diferencia
              actual={a.total}
              anterior={b.total}
              nombre={actual.corto}
            />
          </>
        )}
      </div>
      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="flex flex-col gap-1.5">
            <CardTitle>Qué días se vende más</CardTitle>
            <CardDescription>
              Promedio por día.
              {mayor > 0 &&
                mejores.length === 1 &&
                ` El mejor es el ${mejores[0]}.`}
            </CardDescription>
          </div>
          {previo !== null && (
            <div className="flex gap-4 text-sm">
              <Leyenda color="bg-zinc-400" texto={mayuscula(previo.corto)} />
              <Leyenda color="bg-sky-600" texto={mayuscula(actual.corto)} />
            </div>
          )}
        </CardHeader>
        <CardContent>
          <Barras
            columnas={ROTULO_DIA.map((rotulo, i) => ({
              rotulo,
              monto: a.porDiaSemana[i] ?? null,
              anterior: b === null ? undefined : (b.porDiaSemana[i] ?? 0),
            }))}
          />
        </CardContent>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metrica
          rotulo="Mejor día"
          valor={a.mejorDia === null ? "—" : soles(a.mejorDia.total)}
          detalle={a.mejorDia === null ? undefined : diaLargo(a.mejorDia.dia)}
        />
        <Metrica
          rotulo="Día más bajo"
          valor={a.peorDia === null ? "—" : soles(a.peorDia.total)}
          detalle={a.peorDia === null ? undefined : diaLargo(a.peorDia.dia)}
        />
        <Metrica
          rotulo="Sábados y domingos"
          valor={
            a.promedioFinDeSemana === null ? "—" : soles(a.promedioFinDeSemana)
          }
          detalle="por día"
        />
        <Metrica
          rotulo="Lunes a viernes"
          valor={
            a.promedioLaborables === null ? "—" : soles(a.promedioLaborables)
          }
          detalle="por día"
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Lista
          titulo="Habitaciones más usadas"
          descripcion={
            a.entradasPorDia === null
              ? undefined
              : `Entran ${a.entradasPorDia} clientes por día en promedio`
          }
          vacio="Ningún alquiler en estas fechas."
          filas={a.porHabitacion.map((h) => ({
            nombre: `Habitación ${h.numero}`,
            dato: contar(h.alquileres, "vez", "veces"),
            monto: h.ingresos,
          }))}
        />
        <Lista
          titulo="Promedio por turno de cada cajero"
          descripcion="Lo que se vende en un turno. También depende del horario que le toca."
          vacio="Ningún turno cerrado en estas fechas."
          filas={a.porCajero.map((c) => ({
            nombre: c.nombre,
            dato: contar(c.turnos, "turno", "turnos"),
            monto: c.promedio,
          }))}
        />
        <Lista
          titulo="Cómo pagaron"
          vacio="Ningún cobro en estas fechas."
          filas={a.porMetodoPago.map((m) => ({
            nombre: m.nombre,
            dato: "",
            monto: m.total,
          }))}
        />
        <Lista
          titulo="Ventas de cada día"
          vacio="Ningún día terminado."
          filas={[...a.porDia].reverse().map((x) => ({
            nombre: mayuscula(diaLargo(x.dia)),
            dato: "",
            monto: x.total,
          }))}
        />
      </div>
    </>
  );
}

function Leyenda({ color, texto }: { color: string; texto: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`inline-block size-3 rounded-sm ${color}`} />
      {texto}
    </span>
  );
}

function Diferencia({
  actual,
  anterior,
  nombre,
}: {
  actual: number;
  anterior: number;
  nombre: string;
}) {
  const diferencia = actual - anterior;
  const porcentaje =
    anterior === 0 ? null : Math.round((Math.abs(diferencia) / anterior) * 100);
  if (diferencia === 0)
    return <Metrica rotulo="Diferencia" valor="Igual" detalle="Lo mismo" />;
  const arriba = diferencia > 0;
  return (
    <Metrica
      rotulo="Diferencia"
      valor={`${soles(Math.abs(diferencia))} ${arriba ? "más" : "menos"}`}
      detalle={
        porcentaje === null
          ? "Antes no hubo ventas"
          : `${mayuscula(nombre)}: ${porcentaje}% ${arriba ? "arriba" : "abajo"}`
      }
      tono={arriba ? "bien" : "mal"}
    />
  );
}

/** Los primeros de una lista, con "Ver todo" si hay más. */
function Lista({
  titulo,
  descripcion,
  vacio,
  filas,
}: {
  titulo: string;
  descripcion?: string;
  vacio: string;
  filas: { nombre: string; dato: string; monto: number }[];
}) {
  const [todo, setTodo] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        {descripcion !== undefined && (
          <CardDescription>{descripcion}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="text-sm">
        {filas.length === 0 && <p className="text-muted-foreground">{vacio}</p>}
        <ul className="divide-y">
          {filas.slice(0, todo ? undefined : FILAS_CORTAS).map((f) => (
            <li key={f.nombre} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 truncate">{f.nombre}</span>
              <span className="text-muted-foreground">{f.dato}</span>
              <span className="w-28 text-right tabular-nums">
                {soles(f.monto)}
              </span>
            </li>
          ))}
        </ul>
        {filas.length > FILAS_CORTAS && (
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => setTodo(!todo)}
          >
            {todo ? "Ver menos" : `Ver todo (${filas.length})`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
