import { useState } from "react";
import type { Turno } from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@apurimeno/ui/components/card";
import { Input } from "@apurimeno/ui/components/input";
import { diaYHora, leerSoles } from "@apurimeno/formato";
import { mensajeDe, servidor } from "../lib/servidor";
import { Aviso, Campo } from "./comunes";

/** Cierre forzado de un turno ajeno (CU-20, RF-43). El propio se cierra desde el POS, con arqueo ciego. */
export function ForzarCierre({
  turno,
  cajero,
  onCancelar,
  onCerrado,
}: {
  turno: Turno;
  cajero: string;
  onCancelar: () => void;
  onCerrado: () => void;
}) {
  const [contar, setContar] = useState(false);
  const [contado, setContado] = useState("");
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const centimos = contar ? leerSoles(contado) : null;
  const valido = !contar || centimos !== null;

  const cerrar = async () => {
    setEnviando(true);
    try {
      await servidor.forzarCierre(turno.id, {
        efectivoContado: contar ? centimos : null,
        comentario: comentario.trim() === "" ? null : comentario.trim(),
      });
      onCerrado();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Forzar cierre del turno de {cajero}</CardTitle>
        <CardDescription>
          Abierto: {diaYHora(turno.abiertoEn)} Desde el cierre, {cajero} no
          puede cobrar hasta abrir otro turno.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error !== null && <Aviso tipo="error">{error}</Aviso>}
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={contar}
            onChange={(e) => setContar(e.target.checked)}
          />
          <span>
            Conté el efectivo del cajón
            <span className="block text-xs text-muted-foreground">
              Si lo cuenta, queda registrada la diferencia; si no, solo el
              efectivo esperado.
            </span>
          </span>
        </label>
        {contar && (
          <Campo etiqueta="Efectivo contado (S/)">
            <Input
              inputMode="decimal"
              autoFocus
              value={contado}
              onChange={(e) => setContado(e.target.value)}
            />
          </Campo>
        )}
        <Campo
          etiqueta="Comentario (opcional)"
          ayuda="Por ejemplo, por qué quedó abierto."
        >
          <Input
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
          />
        </Campo>
      </CardContent>
      <CardFooter className="gap-2">
        <Button
          variant="destructive"
          disabled={!valido || enviando}
          onClick={() => void cerrar()}
        >
          {enviando ? "Cerrando…" : "Forzar cierre"}
        </Button>
        <Button variant="ghost" onClick={onCancelar}>
          Cancelar
        </Button>
      </CardFooter>
    </Card>
  );
}
