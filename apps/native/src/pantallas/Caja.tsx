import { useEffect, useState } from "react";
import type {
  MovimientoCaja,
  DetalleCierre,
  TipoMovimientoCaja,
  Turno,
} from "@apurimeno/contracts";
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
import { Aviso } from "../componentes/Aviso";
import { Campo } from "../componentes/Campo";
import { fechaHoraCorta, hora, leerSoles, soles } from "@apurimeno/formato";
import { useClaveIdempotencia } from "../lib/idempotencia";
import { ErrorApi, mensajeDe, servidor } from "../lib/servidor";

/** Apertura del turno (CU-02, RN-32): sin turno abierto no se cobra nada, así que el POS empieza aquí. */
export function AbrirTurno({
  aviso,
  onAbierto,
}: {
  aviso: string | null;
  onAbierto: (turno: Turno) => void;
}) {
  const [inicial, setInicial] = useState("");
  const [error, setError] = useState<string | null>(aviso);
  const [enviando, setEnviando] = useState(false);
  const centimos = leerSoles(inicial);

  const abrir = async () => {
    if (centimos === null) return;
    setEnviando(true);
    setError(null);
    try {
      onAbierto(await servidor.abrirTurno(centimos));
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Abrir turno de caja</CardTitle>
          <CardDescription>
            Cuente el efectivo con el que empieza el cajón.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {error !== null && <Aviso tipo="error">{error}</Aviso>}
          <Campo etiqueta="Efectivo inicial (S/)">
            <Input
              inputMode="decimal"
              autoFocus
              value={inicial}
              onChange={(e) => setInicial(e.target.value)}
              placeholder="0.00"
            />
          </Campo>
        </CardContent>
        <CardFooter>
          <Button
            className="w-full"
            disabled={centimos === null || enviando}
            onClick={() => void abrir()}
          >
            {enviando ? "Abriendo…" : "Abrir turno"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}

interface Props {
  turno: Turno;
  /** El turno quedó cerrado: se muestra el resultado y se sale. */
  onCerrado: (turno: Turno) => void;
}

/**
 * Caja del turno abierto: movimientos manuales de efectivo (CU-18, RF-42) y cierre con arqueo ciego (CU-19,
 * RN-34): el cajero ingresa lo contado sin ver el esperado; el esperado y la diferencia se muestran recién
 * con el turno ya cerrado.
 */
export function Caja({ turno, onCerrado }: Props) {
  const [movimientos, setMovimientos] = useState<MovimientoCaja[]>([]);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Turno abierto</CardTitle>
          <CardDescription>
            Desde {fechaHoraCorta(turno.abiertoEn)} · efectivo inicial{" "}
            {soles(turno.efectivoInicial)}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <NuevoMovimiento
            onRegistrado={(m) => setMovimientos((prev) => [m, ...prev])}
          />
          {movimientos.length > 0 && (
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Registrados en esta sesión</span>
              <ul className="flex flex-col divide-y rounded-md border">
                {movimientos.map((m) => (
                  <li key={m.id} className="flex justify-between px-3 py-2">
                    <span>
                      {hora(m.creadoEn)} ·{" "}
                      {m.tipo === "INGRESO" ? "Ingreso" : "Retiro"} · {m.motivo}
                    </span>
                    <span>
                      {soles(m.tipo === "INGRESO" ? m.monto : -m.monto)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
      <CerrarTurno onCerrado={onCerrado} />
    </div>
  );
}

function NuevoMovimiento({
  onRegistrado,
}: {
  onRegistrado: (m: MovimientoCaja) => void;
}) {
  const [tipo, setTipo] = useState<TipoMovimientoCaja>("RETIRO");
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [clave, renovarClave] = useClaveIdempotencia();
  const centimos = leerSoles(monto);

  const registrar = async () => {
    if (centimos === null) return;
    setEnviando(true);
    setError(null);
    try {
      onRegistrado(
        await servidor.registrarMovimiento(
          { tipo, monto: centimos, motivo },
          clave,
        ),
      );
      renovarClave();
      setMonto("");
      setMotivo("");
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <span className="text-sm font-medium">Movimiento manual de efectivo</span>
      {error !== null && <Aviso tipo="error">{error}</Aviso>}
      <div
        className="flex gap-2"
        role="radiogroup"
        aria-label="Tipo de movimiento"
      >
        {(["RETIRO", "INGRESO"] as const).map((t) => (
          <Button
            key={t}
            type="button"
            role="radio"
            aria-checked={tipo === t}
            variant={tipo === t ? "default" : "outline"}
            size="sm"
            onClick={() => setTipo(t)}
          >
            {t === "RETIRO" ? "Retiro" : "Ingreso"}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-[8rem_1fr] gap-2">
        <Campo etiqueta="Monto (S/)">
          <Input
            inputMode="decimal"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Motivo (obligatorio)">
          <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </Campo>
      </div>
      <Button
        className="self-start"
        disabled={
          centimos === null ||
          centimos === 0 ||
          motivo.trim() === "" ||
          enviando
        }
        onClick={() => void registrar()}
      >
        Registrar {tipo === "RETIRO" ? "retiro" : "ingreso"}
      </Button>
    </div>
  );
}

/**
 * Arqueo ciego. Si lo contado no coincide con el esperado, el servidor exige un comentario (REASON_REQUIRED,
 * decisión 15): el POS lo pide sin revelar el monto esperado ni la diferencia. Tras 3 intentos rechazados, cada
 * intento más necesita un código de autorización de un Administrador (AUTH_CODE_INVALID, decisión 25): el POS
 * muestra el campo y lo vacía después de cada intento, porque cada código se consume.
 */
function CerrarTurno({ onCerrado }: { onCerrado: (turno: Turno) => void }) {
  const [contado, setContado] = useState("");
  const [comentario, setComentario] = useState("");
  const [pideComentario, setPideComentario] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [pideCodigo, setPideCodigo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const centimos = leerSoles(contado);

  const cerrar = async () => {
    if (centimos === null) return;
    setEnviando(true);
    setError(null);
    try {
      onCerrado(
        await servidor.cerrarTurno({
          efectivoContado: centimos,
          comentario: comentario.trim() === "" ? null : comentario.trim(),
          codigoAutorizacion: codigo.trim() === "" ? null : codigo.trim(),
        }),
      );
    } catch (e) {
      if (e instanceof ErrorApi && e.codigo === "AUTH_CODE_INVALID") {
        setPideCodigo(true);
        setError(mensajeDe(e));
      } else if (e instanceof ErrorApi && e.codigo === "REASON_REQUIRED") {
        setPideComentario(true);
        setError(
          "El efectivo contado no coincide con el esperado. Vuelva a contar o explique la diferencia en un comentario.",
        );
      } else setError(mensajeDe(e));
    } finally {
      setCodigo("");
      setEnviando(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cerrar turno</CardTitle>
        <CardDescription>
          Cuente todo el efectivo del cajón. El sistema no muestra cuánto espera
          hasta cerrar.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error !== null && <Aviso tipo="error">{error}</Aviso>}
        <Campo etiqueta="Efectivo contado (S/)">
          <Input
            inputMode="decimal"
            value={contado}
            onChange={(e) => setContado(e.target.value)}
          />
        </Campo>
        <Campo
          etiqueta={pideComentario ? "Comentario (obligatorio)" : "Comentario"}
          ayuda="Obligatorio si el conteo no coincide."
        >
          <Input
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
          />
        </Campo>
        {pideCodigo && (
          <Campo
            etiqueta="Código de autorización"
            ayuda="Pídalo a un Administrador: sirve para un solo intento."
          >
            <Input
              inputMode="numeric"
              autoComplete="off"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
            />
          </Campo>
        )}
      </CardContent>
      <CardFooter>
        <Button
          className="w-full"
          variant="secondary"
          disabled={
            centimos === null ||
            enviando ||
            (pideComentario && comentario.trim() === "") ||
            (pideCodigo && codigo.trim() === "")
          }
          onClick={() => void cerrar()}
        >
          {enviando ? "Cerrando…" : "Cerrar turno"}
        </Button>
      </CardFooter>
    </Card>
  );
}

/** Una línea del cierre: concepto a la izquierda y monto a la derecha. */
function Fila({
  etiqueta,
  valor,
  fuerte = false,
}: {
  etiqueta: string;
  valor: string;
  fuerte?: boolean;
}) {
  return (
    <div className={`flex justify-between ${fuerte ? "font-semibold" : ""}`}>
      <span>{etiqueta}</span>
      <span className="tabular-nums">{valor}</span>
    </div>
  );
}

/**
 * Resultado del arqueo, con el detalle de la caja (decisión 46 de contracts). La sesión ya terminó: lo único que queda
 * es salir. Si el detalle no carga, el resultado del arqueo se muestra igual.
 */
export function ResultadoCierre({
  turno,
  onSalir,
}: {
  turno: Turno;
  onSalir: () => void;
}) {
  const [detalle, setDetalle] = useState<DetalleCierre | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    servidor.detalleCierre(turno.id).then(
      (r) => vigente && setDetalle(r),
      (e: unknown) => vigente && setError(mensajeDe(e)),
    );
    return () => {
      vigente = false;
    };
  }, [turno.id]);

  const diferencia = turno.diferencia ?? 0;
  const enCaja = detalle?.porMetodoPago.filter((m) => m.afectaCaja) ?? [];
  const otros = detalle?.porMetodoPago.filter((m) => !m.afectaCaja) ?? [];

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>Caja cerrada</CardTitle>
        <CardDescription>
          {fechaHoraCorta(turno.abiertoEn)}
          {turno.cerradoEn !== null
            ? ` a ${fechaHoraCorta(turno.cerradoEn)}`
            : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <p
          className={`rounded-md border-2 p-3 text-center text-xl font-bold ${
            diferencia === 0
              ? "border-emerald-600 bg-emerald-50 text-emerald-800"
              : "border-red-700 bg-red-50 text-red-800"
          }`}
        >
          {diferencia === 0
            ? "Caja cuadrada"
            : diferencia < 0
              ? `Faltan ${soles(-diferencia)}`
              : `Sobran ${soles(diferencia)}`}
        </p>

        <section className="flex flex-col gap-1" aria-label="Efectivo">
          <h3 className="font-semibold">Efectivo</h3>
          <Fila
            etiqueta="Con lo que empezó"
            valor={soles(turno.efectivoInicial)}
          />
          {enCaja.map((m) => (
            <Fila
              key={m.metodoPagoId}
              etiqueta={`Cobrado en ${m.nombre.toLowerCase()}`}
              valor={soles(m.cobrado)}
            />
          ))}
          {enCaja
            .filter((m) => m.devuelto > 0)
            .map((m) => (
              <Fila
                key={m.metodoPagoId}
                etiqueta={`Devuelto en ${m.nombre.toLowerCase()}`}
                valor={soles(-m.devuelto)}
              />
            ))}
          {detalle !== null && detalle.ingresosManuales > 0 && (
            <Fila
              etiqueta="Ingresos manuales"
              valor={soles(detalle.ingresosManuales)}
            />
          )}
          {detalle !== null && detalle.retirosManuales > 0 && (
            <Fila etiqueta="Retiros" valor={soles(-detalle.retirosManuales)} />
          )}
          <div className="mt-1 flex flex-col gap-1 border-t pt-2">
            <Fila
              fuerte
              etiqueta="Debería haber"
              valor={soles(turno.efectivoEsperado ?? 0)}
            />
            <Fila
              fuerte
              etiqueta="Dinero contado"
              valor={soles(turno.efectivoContado ?? 0)}
            />
          </div>
        </section>

        {otros.length > 0 && (
          <section className="flex flex-col gap-1" aria-label="Otros pagos">
            <h3 className="font-semibold">Otros pagos (no están en la caja)</h3>
            {otros.map((m) => (
              <div key={m.metodoPagoId} className="flex flex-col gap-1">
                <Fila
                  etiqueta={`Cobrado por ${m.nombre}`}
                  valor={soles(m.cobrado)}
                />
                {m.devuelto > 0 && (
                  <Fila
                    etiqueta={`Devuelto por ${m.nombre}`}
                    valor={soles(-m.devuelto)}
                  />
                )}
              </div>
            ))}
          </section>
        )}

        {detalle !== null && (
          <section className="flex flex-col gap-1" aria-label="Anulaciones">
            <h3 className="font-semibold">Anulaciones</h3>
            <Fila
              etiqueta="Cobros anulados"
              valor={String(detalle.anulaciones)}
            />
            <Fila etiqueta="Total devuelto" valor={soles(detalle.devuelto)} />
          </section>
        )}
        {error !== null && (
          <Aviso tipo="error">No se pudo cargar el detalle: {error}</Aviso>
        )}
        {turno.comentarioCierre !== null && (
          <p className="text-muted-foreground">
            Comentario: {turno.comentarioCierre}
          </p>
        )}
      </CardContent>
      <CardFooter>
        <Button className="w-full" onClick={onSalir}>
          Salir
        </Button>
      </CardFooter>
    </Card>
  );
}
