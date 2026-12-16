import { useCallback, useEffect, useState } from "react";
import type {
  Deuda,
  MetodoPago,
  Tablero as TableroApi,
  Turno,
} from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@apurimeno/ui/components/card";
import { Aviso } from "../componentes/Aviso";
import { TituloHabitacion } from "../componentes/TituloHabitacion";
import { ListaDeudas } from "../componentes/Deudas";
import { BotonLimpieza } from "../componentes/BotonLimpieza";
import { AvisoImpresora } from "../componentes/AvisoImpresora";
import { ESTADO_HABITACION } from "../componentes/estados";
import { fechaHoraCorta } from "@apurimeno/formato";
import { sincronizarReloj } from "../lib/reloj";
import { mensajeDe, servidor } from "../lib/servidor";
import { borrarSesion, tienePermiso, type Sesion } from "../lib/sesion";
import { AbrirTurno, Caja, ResultadoCierre } from "./Caja";
import { HabitacionOcupada } from "./HabitacionOcupada";
import { Ingreso } from "./Ingreso";
import type { CarritoProductos } from "../componentes/ProductosIngreso";
import { Tienda } from "./Tienda";
import { Tablero } from "./Tablero";

/** Cada cuánto se vuelve a pedir el tablero: las salidas y la limpieza cambian estados desde otros equipos. */
const INTERVALO_TABLERO_MS = 15_000;

interface Props {
  sesion: Sesion;
  onSalir: () => void;
}

type Pestana = "habitaciones" | "tienda" | "deudas" | "caja";

const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: "habitaciones", etiqueta: "Habitaciones" },
  { id: "tienda", etiqueta: "Tienda" },
  { id: "deudas", etiqueta: "Deudas" },
  { id: "caja", etiqueta: "Caja" },
];

/** El turno se consulta al entrar y con cada recarga del tablero: si un Administrador lo cerró, se nota enseguida. */
type EstadoTurno =
  | { tipo: "consultando" }
  | { tipo: "sin-turno"; aviso: string | null }
  | { tipo: "abierto"; turno: Turno };

/**
 * Pantalla de trabajo del cajero, en pestañas. Habitaciones: el tablero y, al elegir una habitación, su panel de
 * acciones a la derecha. Tienda: la venta de productos.
 */
export function Principal({ sesion, onSalir }: Props) {
  const [tablero, setTablero] = useState<TableroApi | null>(null);
  /** Habitaciones que entraron sin pagar (decisión 44 de contracts). Se recargan con el tablero. */
  const [deudas, setDeudas] = useState<Deuda[]>([]);
  const [seleccionada, setSeleccionada] = useState<string | null>(null);
  const [metodos, setMetodos] = useState<MetodoPago[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>("habitaciones");
  const [turno, setTurno] = useState<EstadoTurno>({ tipo: "consultando" });
  /** El turno que el cajero acaba de cerrar: solo queda ver el resultado y salir. */
  const [cerrado, setCerrado] = useState<Turno | null>(null);
  /** Sube con cada cobro: el aviso de la impresora se revisa poco después. */
  const [cobros, setCobros] = useState(0);
  /** Productos del ingreso abierto: los agregan el panel de ingreso y la pestaña Tienda. */
  const [carritoIngreso, setCarritoIngreso] = useState<CarritoProductos>(
    new Map(),
  );

  const marcaLimpieza = tienePermiso(sesion, "cleaning.mark_ready");
  const veDeudas = tienePermiso(sesion, "rentals.checkin");

  const cargarTablero = useCallback(async () => {
    try {
      const { turno: abierto } = await servidor.turnoActual();
      setTurno((previo) =>
        abierto !== null
          ? { tipo: "abierto", turno: abierto }
          : previo.tipo === "abierto"
            ? {
                tipo: "sin-turno",
                aviso:
                  "Su turno de caja fue cerrado. Abra uno nuevo para seguir cobrando.",
              }
            : previo.tipo === "sin-turno"
              ? previo
              : { tipo: "sin-turno", aviso: null },
      );
      const [t, d] = await Promise.all([
        servidor.tablero(),
        veDeudas ? servidor.deudas() : [],
      ]);
      setDeudas(d);
      sincronizarReloj(t.ahora);
      setTablero(t);
    } catch (error) {
      setAviso(mensajeDe(error));
    }
  }, [veDeudas]);

  useEffect(() => {
    void cargarTablero();
    const id = window.setInterval(
      () => void cargarTablero(),
      INTERVALO_TABLERO_MS,
    );
    return () => window.clearInterval(id);
  }, [cargarTablero]);

  useEffect(() => {
    servidor
      .metodosPago()
      .then(setMetodos, (e: unknown) => setAviso(mensajeDe(e)));
  }, []);

  /** Tras una operación: aviso de éxito, se cierra el panel y se recarga el tablero. */
  const terminar = useCallback(
    (mensaje: string) => {
      setExito(mensaje);
      setSeleccionada(null);
      setCarritoIngreso(new Map());
      setCobros((n) => n + 1);
      void cargarTablero();
    },
    [cargarTablero],
  );

  /** Cambiar la limpieza no es un cobro: no revisa la impresora. */
  const limpiezaCambiada = (mensaje: string) => {
    setExito(mensaje);
    setSeleccionada(null);
    setCarritoIngreso(new Map());
    void cargarTablero();
  };

  /** Cobrar una deuda no cierra el ingreso que esté a medio llenar. */
  const deudaCobrada = (mensaje: string) => {
    setExito(mensaje);
    setCobros((n) => n + 1);
    void cargarTablero();
  };

  /**
   * Con la caja abierta no se puede cerrar sesión: se lleva al cajero a cerrarla. Se consulta al servidor en el
   * momento, porque un Administrador pudo cerrarla desde el Dashboard. Si no responde, vale lo último que se supo.
   */
  const salir = async () => {
    let abierta = turno.tipo === "abierto";
    try {
      abierta = (await servidor.turnoActual()).turno !== null;
    } catch {
      // Sin respuesta: se decide con el último estado conocido.
    }
    if (!abierta) {
      onSalir();
      return;
    }
    setExito(null);
    setPestana("caja");
    setAviso("Cierre la caja antes de salir.");
    if (turno.tipo !== "abierto") void cargarTablero();
  };

  if (cerrado !== null)
    return (
      <div className="flex min-h-screen items-center bg-muted/30 p-4">
        <ResultadoCierre turno={cerrado} onSalir={onSalir} />
      </div>
    );

  const elegida =
    tablero?.habitaciones.find((h) => h.habitacion.id === seleccionada) ?? null;
  /** Habitación libre con el panel de ingreso abierto: la Tienda agrega sus productos a ese ingreso. */
  const ingresoAbierto =
    elegida !== null && elegida.habitacion.estado === "LIBRE"
      ? elegida.habitacion
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-muted/30">
      <header className="flex items-center justify-between gap-4 border-b bg-background px-4 py-2">
        <div className="flex items-center gap-4">
          <span className="font-semibold">El Apurimeño · POS</span>
          <nav
            className="flex gap-1"
            aria-label="Secciones"
            hidden={turno.tipo !== "abierto"}
          >
            {PESTANAS.map((p) => (
              <Button
                key={p.id}
                variant={pestana === p.id ? "secondary" : "ghost"}
                size="sm"
                aria-current={pestana === p.id ? "page" : undefined}
                onClick={() => {
                  setExito(null);
                  setPestana(p.id);
                }}
              >
                {p.etiqueta}
                {p.id === "deudas" && deudas.length > 0
                  ? ` (${deudas.length})`
                  : ""}
              </Button>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm">
          {turno.tipo === "abierto" && (
            <span className="text-muted-foreground">
              Turno desde {fechaHoraCorta(turno.turno.abiertoEn)}
            </span>
          )}
          <span className="text-muted-foreground">
            Cajero:{" "}
            <span className="font-medium text-foreground">
              {sesion.usuario.nombreUsuario}
            </span>
          </span>
          <Button variant="ghost" size="sm" onClick={() => void salir()}>
            Cerrar sesión
          </Button>
        </div>
      </header>
      <main className="flex flex-1 flex-col gap-3 p-4">
        <AvisoImpresora revision={cobros} />
        {aviso !== null && (
          <Aviso tipo="error" onCerrar={() => setAviso(null)}>
            {aviso}
          </Aviso>
        )}
        {exito !== null && (
          <Aviso tipo="exito" onCerrar={() => setExito(null)}>
            {exito}
          </Aviso>
        )}
        {turno.tipo === "consultando" && (
          <p className="text-sm text-muted-foreground">
            Consultando el turno de caja…
          </p>
        )}
        {turno.tipo === "sin-turno" && (
          <AbrirTurno
            aviso={turno.aviso}
            onAbierto={(abierto) =>
              setTurno({ tipo: "abierto", turno: abierto })
            }
          />
        )}
        {turno.tipo === "abierto" && pestana === "caja" && (
          <Caja
            key={turno.turno.id}
            turno={turno.turno}
            onCerrado={(t) => {
              // La sesión guardada se borra ya: si cierran la ventana sin presionar "Salir", también queda cerrada.
              borrarSesion();
              setCerrado(t);
            }}
          />
        )}
        {turno.tipo === "abierto" && pestana === "deudas" && (
          <section className="flex max-w-2xl flex-col gap-3">
            <h2 className="text-lg font-semibold">Deudas pendientes</h2>
            {deudas.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nadie debe nada.</p>
            ) : (
              <ListaDeudas
                deudas={deudas}
                metodos={metodos}
                onCobrada={deudaCobrada}
              />
            )}
          </section>
        )}
        {turno.tipo === "abierto" && pestana === "tienda" && (
          <Tienda
            sesion={sesion}
            metodos={metodos}
            ocupadas={
              tablero?.habitaciones
                .filter((h) => h.alquiler !== null)
                .map((h) => h.habitacion) ?? []
            }
            ingreso={
              ingresoAbierto === null
                ? null
                : {
                    numero: ingresoAbierto.numero,
                    carrito: carritoIngreso,
                    onCarrito: setCarritoIngreso,
                    onVolver: () => setPestana("habitaciones"),
                  }
            }
          />
        )}
        {/* Las habitaciones quedan montadas al cambiar de pestaña: un ingreso a medio llenar no se pierde. */}
        {turno.tipo === "abierto" &&
          (tablero === null ? (
            <p
              className={
                pestana === "habitaciones"
                  ? "text-sm text-muted-foreground"
                  : "hidden"
              }
            >
              Cargando habitaciones…
            </p>
          ) : (
            <div
              className={
                pestana === "habitaciones" ? "flex items-start gap-4" : "hidden"
              }
            >
              <div className="min-w-0 flex-1">
                <Tablero
                  tablero={tablero}
                  deudas={deudas}
                  seleccionada={seleccionada}
                  onSeleccionar={(id) => {
                    setExito(null);
                    if (id !== seleccionada) setCarritoIngreso(new Map());
                    setSeleccionada(id);
                  }}
                />
              </div>
              {elegida !== null && (
                <aside className="sticky top-4 flex w-[26rem] shrink-0 flex-col gap-3">
                  {marcaLimpieza && elegida.habitacion.estado === "LIBRE" && (
                    <BotonLimpieza
                      key={elegida.habitacion.id}
                      habitacion={elegida.habitacion}
                      onCambiada={limpiezaCambiada}
                    />
                  )}
                  {elegida.habitacion.estado === "LIBRE" ? (
                    <Ingreso
                      key={elegida.habitacion.id}
                      habitacion={elegida.habitacion}
                      sesion={sesion}
                      metodos={metodos}
                      onRegistrado={terminar}
                      deudas={deudas}
                      onDeudaCobrada={deudaCobrada}
                      onCancelar={() => {
                        setSeleccionada(null);
                        setCarritoIngreso(new Map());
                      }}
                      carrito={carritoIngreso}
                      onCarrito={setCarritoIngreso}
                      onElegirEnTienda={() => {
                        setExito(null);
                        setPestana("tienda");
                      }}
                    />
                  ) : elegida.alquiler !== null ? (
                    <HabitacionOcupada
                      key={elegida.alquiler.alquiler.id}
                      habitacion={elegida.habitacion}
                      ocupacion={elegida.alquiler}
                      deuda={
                        deudas.find(
                          (d) => d.alquilerId === elegida.alquiler?.alquiler.id,
                        ) ?? null
                      }
                      sesion={sesion}
                      metodos={metodos}
                      onTerminado={terminar}
                      onActualizar={cargarTablero}
                      onCerrar={() => setSeleccionada(null)}
                    />
                  ) : (
                    <Card>
                      <CardHeader>
                        <CardTitle>
                          <TituloHabitacion
                            numero={elegida.habitacion.numero}
                            antes="Habitación"
                          />
                        </CardTitle>
                        <CardDescription>
                          {
                            ESTADO_HABITACION[elegida.habitacion.estado]
                              .etiqueta
                          }
                        </CardDescription>
                      </CardHeader>
                      {marcaLimpieza &&
                        elegida.habitacion.estado === "PENDIENTE_LIMPIEZA" && (
                          <CardContent>
                            <BotonLimpieza
                              key={elegida.habitacion.id}
                              habitacion={elegida.habitacion}
                              onCambiada={limpiezaCambiada}
                            />
                          </CardContent>
                        )}
                    </Card>
                  )}
                </aside>
              )}
            </div>
          ))}
      </main>
    </div>
  );
}
