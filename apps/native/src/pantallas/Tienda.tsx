import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from "react";
import {
  MILESIMAS_POR_UNIDAD,
  type AjusteEntrada,
  type Habitacion,
  type MetodoPago,
  type PagoEntrada,
  type Producto,
} from "@apurimeno/contracts";
import { cotizarVenta } from "@apurimeno/domain";
import { Button } from "@apurimeno/ui/components/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@apurimeno/ui/components/card";
import { Input } from "@apurimeno/ui/components/input";
import { AjustePuntual } from "../componentes/AjustePuntual";
import { Aviso } from "../componentes/Aviso";
import { Campo } from "../componentes/Campo";
import { BotonCobrar } from "../componentes/BotonCobrar";
import { CantidadEditable } from "../componentes/CantidadEditable";
import { SelectorPago } from "../componentes/SelectorPago";
import type { CarritoProductos } from "../componentes/ProductosIngreso";
import {
  abreviaturaUnidad,
  cantidad as textoCantidad,
  cantidadConUnidad,
  soles,
} from "@apurimeno/formato";
import { useClaveIdempotencia } from "../lib/idempotencia";
import { mensajeDe, servidor } from "../lib/servidor";
import { tienePermiso, type Sesion } from "../lib/sesion";

interface Props {
  sesion: Sesion;
  metodos: readonly MetodoPago[];
  /** Habitaciones ocupadas, para asociar la venta a un huésped (opcional, RN-24). */
  ocupadas: readonly Habitacion[];
  /** Ingreso abierto en Habitaciones: lo que se elige aquí va a ese ingreso y se cobra allá (decisión 37). */
  ingreso: {
    numero: string;
    carrito: CarritoProductos;
    onCarrito: Dispatch<SetStateAction<CarritoProductos>>;
    onVolver: () => void;
  } | null;
}

/**
 * Venta de tienda (CU-11). El lector de código de barras USB escribe como un teclado y termina con Enter: el
 * campo de código busca el producto por código exacto y lo agrega al carrito. Huésped o público lo indica el
 * cajero (RN-22). El total que se muestra lo calcula `cotizarVenta` del dominio; el servidor lo recalcula al
 * cobrar y valida el stock (RN-26). Vender más de lo que hay pide confirmar un aviso (decisión 29 de contracts).
 * Con un ingreso abierto, los productos van a ese ingreso a precio de huésped, salvo que el cajero pase a una
 * venta aparte.
 */
export function Tienda({ sesion, metodos, ocupadas, ingreso }: Props) {
  const [productos, setProductos] = useState<Producto[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [codigo, setCodigo] = useState("");
  const [carritoPropio, setCarritoPropio] = useState<CarritoProductos>(
    new Map(),
  );
  const [aparte, setAparte] = useState(false);
  const modoIngreso = ingreso !== null && !aparte;
  const carrito = modoIngreso ? ingreso.carrito : carritoPropio;
  const setCarrito = modoIngreso ? ingreso.onCarrito : setCarritoPropio;
  const [esHuespedElegido, setEsHuesped] = useState(false);
  const esHuesped = modoIngreso || esHuespedElegido;
  const [habitacionId, setHabitacionId] = useState<string | null>(null);
  const [ajuste, setAjuste] = useState<AjusteEntrada | null>(null);
  const [pago, setPago] = useState<PagoEntrada | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [sinStockConfirmado, setSinStockConfirmado] = useState<string | null>(
    null,
  );
  const [clave, renovarClave] = useClaveIdempotencia();
  const campoCodigo = useRef<HTMLInputElement>(null);

  const cargar = useCallback(() => {
    servidor
      .productos()
      .then(setProductos, (e: unknown) => setError(mensajeDe(e)));
  }, []);
  useEffect(cargar, [cargar]);

  // El carrito guarda milésimas (decisión 31 de contracts): +1 y −1 suman o restan una unidad entera.
  const agregar = (producto: Producto, cantidad = MILESIMAS_POR_UNIDAD) => {
    setExito(null);
    setCarrito((prev) => {
      const siguiente = new Map(prev);
      const nueva = (siguiente.get(producto.id) ?? 0) + cantidad;
      if (nueva <= 0) siguiente.delete(producto.id);
      else siguiente.set(producto.id, nueva);
      return siguiente;
    });
  };

  /** Fija la cantidad escrita a mano (productos por metro, kilo o litro); 0 lo quita del carrito. */
  const fijarCantidad = (producto: Producto, milesimas: number) => {
    setExito(null);
    setCarrito((prev) => {
      const siguiente = new Map(prev);
      if (milesimas <= 0) siguiente.delete(producto.id);
      else siguiente.set(producto.id, milesimas);
      return siguiente;
    });
  };

  const leerCodigo = async (evento: KeyboardEvent<HTMLInputElement>) => {
    if (evento.key !== "Enter") return;
    evento.preventDefault();
    const leido = codigo.trim();
    setCodigo("");
    if (leido === "") return;
    try {
      const [encontrado] = await servidor.productos(leido);
      if (encontrado === undefined)
        setError(`No hay un producto activo con el código ${leido}.`);
      else {
        setError(null);
        agregar(encontrado);
      }
    } catch (e) {
      setError(mensajeDe(e));
    }
  };

  const porId = useMemo(
    () => new Map(productos.map((p) => [p.id, p])),
    [productos],
  );
  const items = [...carrito.entries()].flatMap(([id, cantidad]) => {
    const producto = porId.get(id);
    return producto === undefined ? [] : [{ producto, cantidad }];
  });
  const cotizacion = items.length === 0 ? null : cotizarVenta(items, esHuesped);
  const total = ajuste?.montoAjustado ?? cotizacion?.total ?? 0;
  const excedidos = items.filter(
    ({ producto, cantidad }) =>
      producto.controlaStock && cantidad > producto.stock,
  );
  // La confirmación vale para este carrito y este stock: si cambia cualquiera de los dos, hay que confirmar de nuevo.
  const firmaExcedidos = excedidos
    .map(
      ({ producto, cantidad }) =>
        `${producto.id}:${cantidad}:${producto.stock}`,
    )
    .join();
  const hayExcedidos = excedidos.length > 0;
  const sinStockAprobado =
    !hayExcedidos || sinStockConfirmado === firmaExcedidos;
  const filtrados = productos.filter((p) =>
    p.nombre.toLowerCase().includes(busqueda.trim().toLowerCase()),
  );

  const cobrar = async () => {
    if (pago === null || cotizacion === null) return;
    setEnviando(true);
    setError(null);
    try {
      const ticket = await servidor.registrarVenta(
        {
          items: items.map(({ producto, cantidad }) => ({
            productoId: producto.id,
            cantidadMilesimas: cantidad,
          })),
          esHuesped,
          habitacionReferenciaId: esHuesped ? habitacionId : null,
          ajuste,
          pagos: [{ ...pago, monto: total }],
          confirmarSinStock: hayExcedidos,
        },
        clave,
      );
      renovarClave();
      const vuelto = ticket.pagos.reduce(
        (suma, p) => suma + (p.vuelto ?? 0),
        0,
      );
      setExito(
        `Venta cobrada: ticket #${ticket.numero}, ${soles(ticket.total)}.${vuelto > 0 ? ` Vuelto: ${soles(vuelto)}.` : ""}`,
      );
      setCarrito(new Map());
      setAjuste(null);
      setEsHuesped(false);
      setHabitacionId(null);
      setSinStockConfirmado(null);
      cargar();
      campoCodigo.current?.focus();
    } catch (e) {
      setError(mensajeDe(e));
      // El stock pudo cambiar en otro equipo: al recargarlo aparece el aviso de los productos que ya no alcanzan.
      cargar();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {ingreso !== null && (
        <div
          className={`flex items-center justify-between gap-3 rounded-md border px-4 py-2 text-sm ${modoIngreso ? "border-sky-600 bg-sky-50 text-sky-950" : "bg-background"}`}
        >
          <span>
            {modoIngreso ? (
              <>
                Agregando productos al ingreso de la{" "}
                <span className="font-semibold">
                  habitación {ingreso.numero}
                </span>
                .
              </>
            ) : (
              <>Ingreso de la habitación {ingreso.numero} abierto.</>
            )}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setExito(null);
              setAparte(!aparte);
            }}
          >
            {modoIngreso ? "Venta aparte" : "Agregar al ingreso"}
          </Button>
        </div>
      )}
      <div className="flex items-start gap-4">
        <Card className="min-w-0 flex-1">
          <CardHeader>
            <CardTitle>Productos</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Campo
                etiqueta="Código de barras"
                ayuda="Escanee o escriba el código y pulse Enter."
              >
                <Input
                  ref={campoCodigo}
                  autoFocus
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  onKeyDown={(e) => void leerCodigo(e)}
                />
              </Campo>
              <Campo etiqueta="Buscar por nombre">
                <Input
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
              </Campo>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-2">
              {filtrados.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => agregar(p)}
                    className="flex w-full flex-col items-start rounded-md border bg-background p-3 text-left text-sm hover:bg-muted"
                  >
                    <span className="font-medium">{p.nombre}</span>
                    <span className="text-muted-foreground">
                      Público {soles(p.precioPublico)} · Huésped{" "}
                      {soles(p.precioHuesped)}
                    </span>
                    {p.controlaStock && (
                      <span
                        className={`text-xs ${p.stock <= 0 ? "text-destructive" : "text-muted-foreground"}`}
                      >
                        Stock: {cantidadConUnidad(p.stock, p.unidad)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {filtrados.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No hay productos que coincidan.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="w-[26rem] shrink-0">
          <CardHeader>
            <CardTitle>
              {modoIngreso ? `Ingreso · Habitación ${ingreso.numero}` : "Venta"}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {error !== null && (
              <Aviso tipo="error" onCerrar={() => setError(null)}>
                {error}
              </Aviso>
            )}
            {exito !== null && <Aviso tipo="exito">{exito}</Aviso>}
            {!modoIngreso && (
              <div
                className="flex gap-2"
                role="radiogroup"
                aria-label="Tipo de comprador"
              >
                <Button
                  type="button"
                  role="radio"
                  aria-checked={!esHuesped}
                  variant={!esHuesped ? "default" : "outline"}
                  onClick={() => setEsHuesped(false)}
                >
                  Público
                </Button>
                <Button
                  type="button"
                  role="radio"
                  aria-checked={esHuesped}
                  variant={esHuesped ? "default" : "outline"}
                  onClick={() => setEsHuesped(true)}
                >
                  Huésped
                </Button>
              </div>
            )}
            {!modoIngreso && esHuesped && (
              <Campo etiqueta="Habitación (opcional, solo como referencia)">
                <select
                  className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                  value={habitacionId ?? ""}
                  onChange={(e) =>
                    setHabitacionId(
                      e.target.value === "" ? null : e.target.value,
                    )
                  }
                >
                  <option value="">Sin habitación</option>
                  {ocupadas.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.numero}
                    </option>
                  ))}
                </select>
              </Campo>
            )}
            {items.length === 0 ? (
              <p className="text-muted-foreground">
                {modoIngreso
                  ? "Todavía no hay productos en este ingreso."
                  : "El carrito está vacío."}
              </p>
            ) : (
              <ul className="flex flex-col divide-y rounded-md border">
                {cotizacion?.lineas.map((linea, i) => {
                  const item = items[i];
                  if (item === undefined) return null;
                  const excede =
                    item.producto.controlaStock &&
                    item.cantidad > item.producto.stock;
                  const abreviatura = abreviaturaUnidad(item.producto.unidad);
                  return (
                    <li
                      key={item.producto.id}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="min-w-0">
                        {linea.descripcion}
                        <span className="block text-xs text-muted-foreground">
                          {soles(linea.precioUnitario)}{" "}
                          {abreviatura === "" ? "c/u" : `por ${abreviatura}`}
                          {excede
                            ? ` · stock ${cantidadConUnidad(item.producto.stock, item.producto.unidad)}`
                            : ""}
                        </span>
                      </span>
                      <span className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={`Quitar uno de ${item.producto.nombre}`}
                          onClick={() =>
                            agregar(item.producto, -MILESIMAS_POR_UNIDAD)
                          }
                        >
                          −
                        </Button>
                        {abreviatura === "" ? (
                          <span className="w-6 text-center">
                            {textoCantidad(item.cantidad)}
                          </span>
                        ) : (
                          <CantidadEditable
                            key={item.cantidad}
                            milesimas={item.cantidad}
                            etiqueta={`Cantidad de ${item.producto.nombre} en ${abreviatura}`}
                            onCambio={(m) => fijarCantidad(item.producto, m)}
                          />
                        )}
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={`Agregar uno de ${item.producto.nombre}`}
                          onClick={() => agregar(item.producto)}
                        >
                          +
                        </Button>
                        <span className="w-20 text-right">
                          {soles(linea.importe)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {!modoIngreso && hayExcedidos && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-amber-900"
              >
                <p className="font-medium">Stock insuficiente</p>
                <ul>
                  {excedidos.map(({ producto, cantidad }) => (
                    <li key={producto.id}>
                      {producto.nombre}: hay{" "}
                      {cantidadConUnidad(producto.stock, producto.unidad)}, se
                      venden {cantidadConUnidad(cantidad, producto.unidad)}
                    </li>
                  ))}
                </ul>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={sinStockAprobado}
                    onChange={(e) =>
                      setSinStockConfirmado(
                        e.target.checked ? firmaExcedidos : null,
                      )
                    }
                  />
                  <span>
                    Vender de todos modos. El stock quedará negativo y la venta
                    quedará registrada a mi nombre.
                  </span>
                </label>
              </div>
            )}
            {modoIngreso && cotizacion !== null && (
              <div className="flex justify-between text-base font-semibold">
                <span>Productos (precio huésped)</span>
                <span>{soles(cotizacion.total)}</span>
              </div>
            )}
            {!modoIngreso && cotizacion !== null && (
              <>
                <div className="flex justify-between text-base font-semibold">
                  <span>Total</span>
                  <span>{soles(total)}</span>
                </div>
                {tienePermiso(sesion, "store.manual_adjustment") && (
                  <AjustePuntual
                    key={cotizacion.total}
                    minimo={cotizacion.total}
                    onCambio={setAjuste}
                  />
                )}
                <SelectorPago
                  total={total}
                  metodos={metodos}
                  onCambio={setPago}
                />
              </>
            )}
          </CardContent>
          <CardFooter className="flex gap-2">
            {modoIngreso ? (
              <Button className="flex-1" onClick={ingreso.onVolver}>
                Volver al ingreso
              </Button>
            ) : (
              <BotonCobrar
                total={total}
                pago={pago}
                metodos={metodos}
                deshabilitado={cotizacion === null || !sinStockAprobado}
                enviando={enviando}
                onConfirmar={cobrar}
              />
            )}
            <Button
              variant="outline"
              disabled={items.length === 0}
              onClick={() => {
                setCarrito(new Map());
                setSinStockConfirmado(null);
              }}
            >
              Vaciar
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
