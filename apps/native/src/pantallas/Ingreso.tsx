import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type {
  AjusteEntrada,
  Cliente,
  CotizacionIngresoRespuesta,
  Habitacion,
  MetodoPago,
  PagoEntrada,
} from "@apurimeno/contracts";
import { Badge } from "@apurimeno/ui/components/badge";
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
import { AjustePuntual } from "../componentes/AjustePuntual";
import { TituloHabitacion } from "../componentes/TituloHabitacion";
import { Aviso } from "../componentes/Aviso";
import { Campo } from "../componentes/Campo";
import {
  SelectorCliente,
  type BorradorCliente,
} from "../componentes/SelectorCliente";
import { BotonCobrar } from "../componentes/BotonCobrar";
import {
  ProductosIngreso,
  type CarritoProductos,
  type ProductosElegidos,
} from "../componentes/ProductosIngreso";
import { SelectorPago } from "../componentes/SelectorPago";
import { cantidad, hora, soles } from "@apurimeno/formato";
import { useClaveIdempotencia } from "../lib/idempotencia";
import { mensajeDe, servidor } from "../lib/servidor";
import { tienePermiso, type Sesion } from "../lib/sesion";

/** Selección rápida de horas pagadas al ingresar (RF-64); también se puede escribir otra cantidad. */
const HORAS_RAPIDAS = [1, 2, 5] as const;

interface Props {
  habitacion: Habitacion;
  sesion: Sesion;
  metodos: readonly MetodoPago[];
  onRegistrado: (mensaje: string) => void;
  onCancelar: () => void;
  /** Productos elegidos para este ingreso: viven en Principal para que la Tienda pueda agregar mientras está abierto. */
  carrito: CarritoProductos;
  onCarrito: Dispatch<SetStateAction<CarritoProductos>>;
  /** Lleva a la pestaña Tienda para elegir productos en la cuadrícula, con este ingreso abierto. */
  onElegirEnTienda: () => void;
}

/**
 * Ingreso (CU-04). El precio lo calcula el servidor en cada cambio (POST /alquileres/cotizacion): precio de
 * lista o especial si el cliente lo tiene para esta habitación (RN-14), más las horas pagadas al ingresar
 * (RN-08). El POS solo muestra la cotización, deja ajustar si hay permiso, y cobra.
 * Con productos (decisión 37 de contracts), se cobran juntos: un total, un pago y un comprobante. El ajuste solo
 * cambia el precio de la habitación.
 */
export function Ingreso({
  habitacion,
  sesion,
  metodos,
  onRegistrado,
  onCancelar,
  carrito,
  onCarrito,
  onElegirEnTienda,
}: Props) {
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [borrador, setBorrador] = useState<BorradorCliente>({ nuevo: null });
  // El cliente escrito que no se eligió de la lista se registra al cobrar.
  const clientePendiente = cliente === null ? borrador.nuevo : null;
  // Decisión 43 de contracts: sin DNI ni nombre no se alquila.
  const sinCliente = cliente === null && clientePendiente === null;
  const [horas, setHoras] = useState(0);
  const [cotizacion, setCotizacion] =
    useState<CotizacionIngresoRespuesta | null>(null);
  const [ajuste, setAjuste] = useState<AjusteEntrada | null>(null);
  const [pago, setPago] = useState<PagoEntrada | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Decisión 35: código de un Administrador para dejar entrar a un cliente vetado. */
  const [codigoVeto, setCodigoVeto] = useState("");
  const vetado = cliente !== null && cliente.veto !== null;
  const [productos, setProductos] = useState<ProductosElegidos>({
    items: [],
    cotizacion: null,
    confirmarSinStock: false,
    listo: true,
  });
  const [clave, renovarClave] = useClaveIdempotencia();

  useEffect(() => {
    let vigente = true;
    setCotizacion(null);
    servidor
      .cotizarIngreso({
        habitacionId: habitacion.id,
        clienteId: cliente?.id ?? null,
        horasAdicionalesAlIngreso: horas,
      })
      .then(
        (c) => vigente && setCotizacion(c),
        (e: unknown) => vigente && setError(mensajeDe(e)),
      );
    return () => {
      vigente = false;
    };
  }, [habitacion.id, cliente, horas]);

  const totalHabitacion = ajuste?.montoAjustado ?? cotizacion?.total ?? 0;
  const totalProductos = productos.cotizacion?.total ?? 0;
  const total = totalHabitacion + totalProductos;

  const confirmar = async () => {
    if (pago === null || cotizacion === null) return;
    setEnviando(true);
    setError(null);
    try {
      let clienteId = cliente?.id ?? null;
      if (clientePendiente !== null) {
        // Un cliente nuevo no tiene precio especial ni veto: la cotización a precio de lista sigue valiendo.
        const creado = await servidor.crearCliente(clientePendiente);
        setCliente(creado);
        clienteId = creado.id;
      }
      const r = await servidor.registrarIngreso(
        {
          habitacionId: habitacion.id,
          clienteId,
          horasAdicionalesAlIngreso: horas,
          ajuste,
          pagos: [{ ...pago, monto: total }],
          codigoAutorizacion: vetado ? codigoVeto.trim() : null,
          productos:
            productos.items.length === 0
              ? null
              : {
                  items: productos.items.map(({ producto, cantidad }) => ({
                    productoId: producto.id,
                    cantidadMilesimas: cantidad,
                  })),
                  confirmarSinStock: productos.confirmarSinStock,
                },
        },
        clave,
      );
      renovarClave();
      const vuelto = [...r.ticket.pagos, ...(r.venta?.pagos ?? [])].reduce(
        (suma, p) => suma + (p.vuelto ?? 0),
        0,
      );
      onRegistrado(
        `Ingreso registrado: habitación ${habitacion.numero}, sale a las ${hora(r.alquiler.salidaProgramadaEn)}.` +
          (r.venta !== null
            ? ` Con productos por ${soles(r.venta.total)}.`
            : "") +
          (vuelto > 0 ? ` Vuelto: ${soles(vuelto)}.` : ""),
      );
    } catch (e) {
      // La clave se conserva: reintentar no cobra dos veces (RF-59).
      setError(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <TituloHabitacion numero={habitacion.numero} antes="Ingreso" />
        </CardTitle>
        <CardDescription>
          {habitacion.descripcion ?? "Habitación libre"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error !== null && (
          <Aviso tipo="error" onCerrar={() => setError(null)}>
            {error}
          </Aviso>
        )}
        <SelectorCliente
          cliente={cliente}
          onCambio={setCliente}
          onBorrador={setBorrador}
        />
        {vetado && (
          <Campo
            etiqueta="Código de autorización"
            ayuda="Cliente vetado: solo entra con un código de un Administrador (Dashboard → Códigos de autorización)."
          >
            <Input
              value={codigoVeto}
              onChange={(e) => setCodigoVeto(e.target.value)}
            />
          </Campo>
        )}

        <div className="flex flex-col gap-1.5 text-sm font-medium">
          Horas adicionales pagadas al ingresar
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={horas === 0 ? "default" : "outline"}
              size="sm"
              onClick={() => setHoras(0)}
            >
              Ninguna
            </Button>
            {HORAS_RAPIDAS.map((h) => (
              <Button
                key={h}
                type="button"
                variant={horas === h ? "default" : "outline"}
                size="sm"
                onClick={() => setHoras(h)}
              >
                +{h} h
              </Button>
            ))}
            <Input
              aria-label="Otra cantidad de horas"
              className="w-20"
              inputMode="numeric"
              value={String(horas)}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                setHoras(Number.isFinite(n) && n >= 0 ? Math.min(n, 48) : 0);
              }}
            />
          </div>
        </div>

        <ProductosIngreso
          carrito={carrito}
          onCarrito={onCarrito}
          onCambio={setProductos}
          onElegirEnTienda={onElegirEnTienda}
        />

        {cotizacion === null ? (
          <p className="text-sm text-muted-foreground">Calculando precio…</p>
        ) : (
          <div className="flex flex-col gap-2 rounded-md bg-muted/50 p-3 text-sm">
            {cotizacion.origenPrecio === "PRECIO_ESPECIAL" && (
              <Badge className="self-start bg-indigo-600 text-white">
                Precio especial del cliente
              </Badge>
            )}
            {cotizacion.lineas.map((l) => (
              <div key={l.descripcion} className="flex justify-between">
                <span>
                  {l.descripcion}
                  {/* En milésimas (decisión 31 de contracts): 2000 = 2 horas. */}
                  {l.cantidad > 1000 ? ` × ${cantidad(l.cantidad)}` : ""}
                </span>
                <span>{soles(l.importe)}</span>
              </div>
            ))}
            {ajuste !== null && (
              <div className="flex justify-between text-muted-foreground">
                <span>Precio ajustado</span>
                <span>{soles(ajuste.montoAjustado)}</span>
              </div>
            )}
            {productos.cotizacion?.lineas.map((l, i) => (
              <div key={`producto-${i}`} className="flex justify-between">
                <span>
                  {l.descripcion}
                  {l.cantidad !== 1000 ? ` × ${cantidad(l.cantidad)}` : ""}
                </span>
                <span>{soles(l.importe)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
              <span>Total</span>
              <span>{soles(total)}</span>
            </div>
            <span className="text-muted-foreground">
              Salida programada: {hora(cotizacion.salidaProgramadaEn)}
            </span>
          </div>
        )}

        {cotizacion !== null &&
          tienePermiso(sesion, "rentals.manual_adjustment") && (
            // Las horas tienen precio libre; la habitación no baja (decisión 39 de contracts).
            <AjustePuntual
              key={cotizacion.total}
              minimo={
                cotizacion.lineas.find((l) => l.tipo === "BASE_HABITACION")
                  ?.importe ?? cotizacion.total
              }
              motivoObligatorio={false}
              onCambio={setAjuste}
            />
          )}
        {cotizacion !== null && (
          <SelectorPago total={total} metodos={metodos} onCambio={setPago} />
        )}
        {sinCliente && (
          <p className="text-sm text-amber-900">
            Escriba el DNI o el nombre del cliente para cobrar.
          </p>
        )}
      </CardContent>
      <CardFooter className="flex gap-2">
        <BotonCobrar
          total={total}
          pago={pago}
          metodos={metodos}
          deshabilitado={
            cotizacion === null ||
            sinCliente ||
            !productos.listo ||
            (vetado && codigoVeto.trim() === "")
          }
          enviando={enviando}
          onConfirmar={confirmar}
        />
        <Button variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
      </CardFooter>
    </Card>
  );
}
