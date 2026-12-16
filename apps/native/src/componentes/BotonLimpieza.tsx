import { useState } from "react";
import type { Habitacion } from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import { mensajeDe, servidor } from "../lib/servidor";
import { Aviso } from "./Aviso";

/**
 * Por limpiar → "Limpio"; libre → "Está sucia", para corregir una habitación marcada limpia por error
 * (decisión 45 de contracts).
 */
export function BotonLimpieza({
  habitacion,
  onCambiada,
}: {
  habitacion: Habitacion;
  onCambiada: (mensaje: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const libre = habitacion.estado === "LIBRE";

  const cambiar = async () => {
    setEnviando(true);
    setError(null);
    try {
      if (libre) await servidor.marcarSucia(habitacion.id);
      else await servidor.marcarLimpia(habitacion.id);
      onCambiada(
        libre
          ? `Habitación ${habitacion.numero}: queda por limpiar.`
          : `Habitación ${habitacion.numero}: limpia y libre.`,
      );
    } catch (e) {
      setError(mensajeDe(e));
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {error !== null && <Aviso tipo="error">{error}</Aviso>}
      <Button
        type="button"
        variant={libre ? "outline" : "default"}
        className={
          libre
            ? "w-full"
            : "h-14 w-full bg-emerald-600 text-xl font-bold text-white hover:bg-emerald-700"
        }
        disabled={enviando}
        onClick={() => void cambiar()}
      >
        {libre ? "Está sucia, pasar a limpieza" : "Limpio"}
      </Button>
    </div>
  );
}
