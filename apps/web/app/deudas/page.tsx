"use client";

import { useState } from "react";
import type { Deuda } from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import { Input } from "@apurimeno/ui/components/input";
import { fechaHora, soles } from "@apurimeno/formato";
import { Aviso, Encabezado } from "../../src/componentes/comunes";
import { useCarga } from "../../src/lib/carga";
import { mensajeDe, servidor } from "../../src/lib/servidor";

/**
 * Habitaciones que entraron sin pagar y siguen debiendo (decisión 44 de contracts). Se cobran en el POS, con la caja
 * abierta; aquí solo se ven y se anulan las que ya no se van a cobrar.
 */
export default function Deudas() {
  const { datos, error, recargar } = useCarga(() => servidor.deudas(), []);
  const [exito, setExito] = useState<string | null>(null);
  const deudas = datos ?? [];

  return (
    <>
      <Encabezado
        titulo="Deudas"
        descripcion="Habitaciones que entraron sin pagar. Se cobran en el POS."
      />
      {error !== null && <Aviso tipo="error">{error}</Aviso>}
      {exito !== null && (
        <Aviso tipo="exito" onCerrar={() => setExito(null)}>
          {exito}
        </Aviso>
      )}
      {datos !== null && deudas.length === 0 && (
        <p className="text-sm text-muted-foreground">Nadie debe nada.</p>
      )}
      {deudas.length > 0 && (
        <>
          <p className="text-lg">
            Deben en total{" "}
            <span className="font-semibold">
              {soles(deudas.reduce((suma, d) => suma + d.monto, 0))}
            </span>
          </p>
          <div className="overflow-x-auto rounded-md border bg-background">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Cliente</th>
                  <th className="px-3 py-2 font-medium">Habitación</th>
                  <th className="px-3 py-2 font-medium">Ingreso</th>
                  <th className="px-3 py-2 font-medium">Cajero</th>
                  <th className="px-3 py-2 font-medium">Situación</th>
                  <th className="px-3 py-2 text-right font-medium">Debe</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {deudas.map((d) => (
                  <Fila
                    key={d.id}
                    deuda={d}
                    onAnulada={() => {
                      setExito(
                        `Deuda de la habitación ${d.habitacionNumero} anulada.`,
                      );
                      void recargar();
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function Fila({ deuda, onAnulada }: { deuda: Deuda; onAnulada: () => void }) {
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const anular = async () => {
    setEnviando(true);
    setError(null);
    try {
      await servidor.anularDeuda(deuda.id, motivo);
      onAnulada();
    } catch (e) {
      setError(mensajeDe(e));
      setEnviando(false);
    }
  };

  return (
    <>
      <tr>
        <td className="px-3 py-2">
          <span className="font-medium">
            {deuda.cliente.nombre ?? "Sin nombre"}
          </span>
          {deuda.cliente.documento !== null && (
            <span className="block text-xs text-muted-foreground">
              DNI {deuda.cliente.documento}
            </span>
          )}
        </td>
        <td className="px-3 py-2">{deuda.habitacionNumero}</td>
        <td className="px-3 py-2">{fechaHora(deuda.registradaEn)}</td>
        <td className="px-3 py-2">{deuda.registradaPorNombre}</td>
        <td className="px-3 py-2">
          {deuda.alquilerAbierto
            ? "Sigue en la habitación"
            : `Ya salió: ${deuda.motivoSalida ?? "sin motivo"}`}
        </td>
        <td className="px-3 py-2 text-right font-semibold">
          {soles(deuda.monto)}
        </td>
        <td className="px-3 py-2 text-right">
          {!anulando && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAnulando(true)}
            >
              Anular
            </Button>
          )}
        </td>
      </tr>
      {anulando && (
        <tr className="border-t-0">
          <td colSpan={7} className="px-3 pb-3">
            {error !== null && <Aviso tipo="error">{error}</Aviso>}
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void anular();
              }}
            >
              <Input
                autoFocus
                className="max-w-md"
                aria-label="Motivo para anular la deuda"
                placeholder="Por qué ya no se va a cobrar"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={enviando || motivo.trim() === ""}
              >
                {enviando ? "Anulando…" : "Anular la deuda"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAnulando(false)}
              >
                Volver
              </Button>
            </form>
          </td>
        </tr>
      )}
    </>
  );
}
