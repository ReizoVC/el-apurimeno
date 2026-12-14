import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from "react";
import { MILESIMAS_POR_UNIDAD, type Producto } from "@apurimeno/contracts";
import { cotizarVenta, type Cotizacion } from "@apurimeno/domain";
import { Button } from "@apurimeno/ui/components/button";
import { Input } from "@apurimeno/ui/components/input";
import {
  abreviaturaUnidad,
  cantidad as textoCantidad,
  cantidadConUnidad,
  soles,
} from "@apurimeno/formato";
import { CantidadEditable } from "./CantidadEditable";
import { mensajeDe, servidor } from "../lib/servidor";

/** Lo que el ingreso necesita de los productos elegidos (decisión 37 de contracts). */
export interface ProductosElegidos {
  items: { producto: Producto; cantidad: number }[];
  /** Cotización a precio de huésped; null si no hay productos. */
  cotizacion: Cotizacion | null;
  /** Hay productos que superan el stock y el cajero confirmó venderlos igual. */
  confirmarSinStock: boolean;
  /** false mientras falte confirmar la venta sin stock. */
  listo: boolean;
}

/** Cantidad en milésimas por id de producto. */
export type CarritoProductos = Map<string, number>;

const MAXIMO_SUGERENCIAS = 6;

/**
 * Productos que el huésped compra al ingresar (decisión 37). Siempre a precio de huésped: el total lo calcula
 * `cotizarVenta` del dominio, y el servidor lo recalcula al cobrar. El campo busca por nombre o, con Enter, por el
 * código de barras que escribe el lector USB. El carrito lo guarda Principal: la pestaña Tienda también agrega a
 * él mientras el ingreso está abierto.
 */
export function ProductosIngreso({
  carrito,
  onCarrito: setCarrito,
  onCambio,
  onElegirEnTienda,
}: {
  carrito: CarritoProductos;
  onCarrito: Dispatch<SetStateAction<CarritoProductos>>;
  onCambio: (elegidos: ProductosElegidos) => void;
  onElegirEnTienda: () => void;
}) {
  const [productos, setProductos] = useState<Producto[]>([]);
  const [texto, setTexto] = useState("");
  const [sinStockConfirmado, setSinStockConfirmado] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    servidor
      .productos()
      .then(setProductos, (e: unknown) => setError(mensajeDe(e)));
  }, []);

  const porId = useMemo(
    () => new Map(productos.map((p) => [p.id, p])),
    [productos],
  );
  // Un producto agregado desde la Tienda que esta lista aún no tiene (creado después de abrir el ingreso).
  const faltaAlguno = [...carrito.keys()].some((id) => !porId.has(id));
  useEffect(() => {
    if (!faltaAlguno) return;
    servidor
      .productos()
      .then(setProductos, (e: unknown) => setError(mensajeDe(e)));
  }, [faltaAlguno]);
  const items = [...carrito.entries()].flatMap(([id, cantidad]) => {
    const producto = porId.get(id);
    return producto === undefined ? [] : [{ producto, cantidad }];
  });
  const cotizacion = items.length === 0 ? null : cotizarVenta(items, true);
  const excedidos = items.filter(
    ({ producto, cantidad }) =>
      producto.controlaStock && cantidad > producto.stock,
  );
  const firmaExcedidos = excedidos
    .map(
      ({ producto, cantidad }) =>
        `${producto.id}:${cantidad}:${producto.stock}`,
    )
    .join();
  const hayExcedidos = excedidos.length > 0;
  const listo = !hayExcedidos || sinStockConfirmado === firmaExcedidos;

  // Avisa al ingreso cada vez que cambia lo elegido (la firma evita avisar en cada render).
  const firma = `${items.map((i) => `${i.producto.id}:${i.cantidad}`).join()}|${listo}`;
  useEffect(() => {
    onCambio({ items, cotizacion, confirmarSinStock: hayExcedidos, listo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firma]);

  const fijar = (producto: Producto, milesimas: number) =>
    setCarrito((prev) => {
      const siguiente = new Map(prev);
      if (milesimas <= 0) siguiente.delete(producto.id);
      else siguiente.set(producto.id, milesimas);
      return siguiente;
    });
  const agregar = (producto: Producto, delta = MILESIMAS_POR_UNIDAD) =>
    setCarrito((prev) => {
      const siguiente = new Map(prev);
      const nueva = (prev.get(producto.id) ?? 0) + delta;
      if (nueva <= 0) siguiente.delete(producto.id);
      else siguiente.set(producto.id, nueva);
      return siguiente;
    });

  const buscado = texto.trim().toLowerCase();
  const sugerencias =
    buscado === ""
      ? []
      : productos
          .filter((p) => p.nombre.toLowerCase().includes(buscado))
          .slice(0, MAXIMO_SUGERENCIAS);

  const alPulsarTecla = async (evento: KeyboardEvent<HTMLInputElement>) => {
    if (evento.key !== "Enter") return;
    evento.preventDefault();
    const leido = texto.trim();
    if (leido === "") return;
    const unico = sugerencias.length === 1 ? sugerencias[0] : undefined;
    if (unico !== undefined) {
      agregar(unico);
      setTexto("");
      return;
    }
    try {
      const [encontrado] = await servidor.productos(leido);
      if (encontrado === undefined) {
        setError(
          `No hay un producto activo con el código o nombre «${leido}».`,
        );
        return;
      }
      setError(null);
      agregar(encontrado);
      setTexto("");
    } catch (e) {
      setError(mensajeDe(e));
    }
  };

  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between">
        <span className="font-medium">Productos (opcional)</span>
        <Button variant="outline" size="sm" onClick={onElegirEnTienda}>
          Elegir en la tienda
        </Button>
      </div>
      <Input
        aria-label="Buscar o escanear un producto"
        placeholder="Nombre o código de barras"
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => void alPulsarTecla(e)}
      />
      {error !== null && <p className="text-destructive">{error}</p>}
      {sugerencias.length > 0 && (
        <ul className="flex flex-col divide-y rounded-md border">
          {sugerencias.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="flex w-full justify-between px-3 py-2 text-left hover:bg-muted"
                onClick={() => {
                  agregar(p);
                  setTexto("");
                }}
              >
                <span>{p.nombre}</span>
                <span className="text-muted-foreground">
                  {soles(p.precioHuesped)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {cotizacion !== null && (
        <ul className="flex flex-col divide-y rounded-md border">
          {cotizacion.lineas.map((linea, i) => {
            const item = items[i];
            if (item === undefined) return null;
            const abreviatura = abreviaturaUnidad(item.producto.unidad);
            return (
              <li
                key={item.producto.id}
                className="flex items-center justify-between gap-2 px-3 py-1.5"
              >
                <span className="min-w-0">{linea.descripcion}</span>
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
                      onCambio={(m) => fijar(item.producto, m)}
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
                  <span className="w-16 text-right">
                    {soles(linea.importe)}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {hayExcedidos && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-amber-900"
        >
          <p className="font-medium">Stock insuficiente</p>
          <ul>
            {excedidos.map(({ producto, cantidad }) => (
              <li key={producto.id}>
                {producto.nombre}: hay{" "}
                {cantidadConUnidad(producto.stock, producto.unidad)}, se venden{" "}
                {cantidadConUnidad(cantidad, producto.unidad)}
              </li>
            ))}
          </ul>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={listo}
              onChange={(e) =>
                setSinStockConfirmado(e.target.checked ? firmaExcedidos : null)
              }
            />
            <span>
              Vender de todos modos. El stock quedará negativo y la venta
              quedará registrada a mi nombre.
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
