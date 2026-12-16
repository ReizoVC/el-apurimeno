"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FilaTurno } from "@apurimeno/contracts";
import { Badge } from "@apurimeno/ui/components/badge";
import { Button } from "@apurimeno/ui/components/button";
import { Card, CardContent } from "@apurimeno/ui/components/card";
import { Input } from "@apurimeno/ui/components/input";
import {
  diaLargo,
  diaLima,
  diaYHora,
  duracion,
  periodoDeDias,
  soles,
  sumarDias,
} from "@apurimeno/formato";
import { Aviso, Campo, Encabezado } from "../../src/componentes/comunes";
import { EstadoCaja } from "../../src/componentes/EstadoCaja";
import { hoyLima, type Dias } from "../../src/componentes/Periodo";
import { useCarga } from "../../src/lib/carga";
import { servidor } from "../../src/lib/servidor";

/** Cómo le fue a cada cajero y si cuadró su caja (decisión 47 de contracts). */
export default function PaginaTurnos() {
  return (
    <Suspense>
      <Turnos />
    </Suspense>
  );
}

const PATRON_DIA = /^\d{4}-\d{2}-\d{2}$/;

function Turnos() {
  const router = useRouter();
  const parametros = useSearchParams();
  const hoy = hoyLima();
  const ayer = sumarDias(hoy, -1);
  // Las fechas van en la dirección: al volver del registro de un turno se conservan.
  const desdeUrl = parametros.get("desde") ?? "";
  const hastaUrl = parametros.get("hasta") ?? "";
  const enUrl =
    PATRON_DIA.test(desdeUrl) &&
    PATRON_DIA.test(hastaUrl) &&
    desdeUrl <= hastaUrl;
  const desde = enUrl ? desdeUrl : ayer;
  const hasta = enUrl ? hastaUrl : hoy;

  const atajos: { etiqueta: string; dias: Dias }[] = [
    { etiqueta: "Hoy", dias: { desde: hoy, hasta: hoy } },
    { etiqueta: "Ayer", dias: { desde: ayer, hasta: ayer } },
    { etiqueta: "Últimos 2 días", dias: { desde: ayer, hasta: hoy } },
  ];
  const esActual = (d: Dias) => d.desde === desde && d.hasta === hasta;
  const [eligiendo, setEligiendo] = useState(
    () => !atajos.some((a) => esActual(a.dias)),
  );
  const datos = useCarga(
    () => servidor.reporteTurnos(periodoDeDias(desde, hasta)),
    [desde, hasta],
  );
  const ir = (d: Dias) =>
    router.replace(`/turnos?desde=${d.desde}&hasta=${d.hasta}`);

  const porDia = new Map<string, FilaTurno[]>();
  for (const fila of datos.datos ?? []) {
    const dia = diaLima(fila.turno.abiertoEn);
    porDia.set(dia, [...(porDia.get(dia) ?? []), fila]);
  }
  const titulo = (dia: string) => {
    const largo = diaLargo(dia);
    if (dia === hoy) return `Hoy, ${largo}`;
    if (dia === ayer) return `Ayer, ${largo}`;
    return largo.charAt(0).toUpperCase() + largo.slice(1);
  };

  return (
    <>
      <Encabezado
        titulo="Turnos"
        descripcion="Cómo le fue a cada cajero y si cuadró su caja"
      />
      <div className="flex flex-wrap items-center gap-2">
        {atajos.map((a) => (
          <Button
            key={a.etiqueta}
            variant={!eligiendo && esActual(a.dias) ? "default" : "outline"}
            onClick={() => {
              setEligiendo(false);
              ir(a.dias);
            }}
          >
            {a.etiqueta}
          </Button>
        ))}
        <Button
          variant={eligiendo ? "default" : "outline"}
          onClick={() => setEligiendo(true)}
        >
          Elegir fechas
        </Button>
      </div>
      {eligiendo && <ElegirFechas valor={{ desde, hasta }} onCambio={ir} />}
      {datos.error !== null && <Aviso tipo="error">{datos.error}</Aviso>}
      {datos.cargando && datos.datos === null && (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      )}
      {datos.datos?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nadie abrió caja en esas fechas.
        </p>
      )}
      {[...porDia].map(([dia, filas]) => (
        <section key={dia} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{titulo(dia)}</h2>
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {filas.map((f) => (
              <TarjetaTurno
                key={f.turno.id}
                fila={f}
                enlace={`/turnos/registro?id=${encodeURIComponent(f.turno.id)}&desde=${desde}&hasta=${hasta}`}
              />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function ElegirFechas({
  valor,
  onCambio,
}: {
  valor: Dias;
  onCambio: (dias: Dias) => void;
}) {
  const [desde, setDesde] = useState(valor.desde);
  const [hasta, setHasta] = useState(valor.hasta);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Campo etiqueta="Desde">
        <Input
          type="date"
          value={desde}
          onChange={(e) => setDesde(e.target.value)}
        />
      </Campo>
      <Campo etiqueta="Hasta">
        <Input
          type="date"
          value={hasta}
          onChange={(e) => setHasta(e.target.value)}
        />
      </Campo>
      <Button
        disabled={desde === "" || hasta === "" || desde > hasta}
        onClick={() => onCambio({ desde, hasta })}
      >
        Ver
      </Button>
    </div>
  );
}

function Linea({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{etiqueta}</span>
      <span>{valor}</span>
    </div>
  );
}

function TarjetaTurno({ fila, enlace }: { fila: FilaTurno; enlace: string }) {
  const { turno } = fila;
  const abierto = turno.estado === "ABIERTO";
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 text-sm">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">{fila.cajeroNombre}</h3>
          <Badge
            variant={abierto ? "default" : "secondary"}
            className={abierto ? "bg-sky-600 text-white" : ""}
          >
            {abierto ? "En turno" : "Finalizado"}
          </Badge>
        </div>
        <div className="flex flex-col gap-1">
          <Linea etiqueta="Entró" valor={diaYHora(turno.abiertoEn)} />
          <Linea
            etiqueta="Salió"
            valor={
              turno.cerradoEn === null
                ? `Todavía no, lleva ${duracion(Date.now() - Date.parse(turno.abiertoEn))}`
                : diaYHora(turno.cerradoEn)
            }
          />
        </div>
        <div className="border-t pt-3">
          <p className="text-muted-foreground">Vendido</p>
          <p className="text-3xl font-bold tabular-nums">
            {soles(fila.vendido)}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <Linea etiqueta="Habitaciones" valor={String(fila.habitaciones)} />
          <Linea etiqueta="Productos" valor={String(fila.productos)} />
        </div>
        <div className="flex items-center justify-between gap-3 border-t pt-3">
          <EstadoCaja turno={turno} />
          <Button variant="outline" size="sm" asChild>
            <Link href={enlace}>Ver registro</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
