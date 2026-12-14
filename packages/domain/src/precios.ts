import type {
  AjustePuntual,
  Alquiler,
  Centimos,
  Habitacion,
  Id,
  LineaTicket,
  OrigenPrecioAlquiler,
  ParametrosTiempoPrecio,
  PrecioEspecialCliente,
  Producto,
} from "@apurimeno/contracts";
import { MILESIMAS_POR_UNIDAD, importeDeLinea } from "@apurimeno/contracts";
import { abreviaturaUnidad } from "@apurimeno/formato";
import { ErrorNegocio } from "./errores.js";
import { asegurarCantidadDeProducto, asegurarCentimos, motivoRequerido } from "./interno.js";

/** Línea de ticket antes de persistirse: el backend le asigna `id`. */
export type BorradorLinea = Omit<LineaTicket, "id">;

/** Monto a cobrar por una operación, antes de recibir el pago. */
export interface Cotizacion {
  lineas: BorradorLinea[];
  total: Centimos;
  ajustePuntual: AjustePuntual | null;
}

function sumar(lineas: readonly BorradorLinea[]): Centimos {
  return lineas.reduce((total, linea) => total + linea.importe, 0);
}

/** `cantidad` en milésimas (decisión 31 de contracts); el importe se redondea al céntimo. */
function linea(
  tipo: BorradorLinea["tipo"],
  descripcion: string,
  cantidad: number,
  precioUnitario: number,
  productoId: Id | null = null,
): BorradorLinea {
  return { tipo, descripcion, cantidad, precioUnitario, importe: importeDeLinea(cantidad, precioUnitario), productoId };
}

const UNA = MILESIMAS_POR_UNIDAD;

/**
 * Precio de la habitación para un ingreso (RN-13, RN-14, RN-15, RF-02, RF-17).
 * El precio especial reemplaza al de lista, y solo si coincide exactamente el cliente y la habitación.
 */
export function resolverPrecioHabitacion(
  habitacion: Habitacion,
  clienteId: Id | null,
  preciosEspeciales: readonly PrecioEspecialCliente[],
): { origenPrecio: OrigenPrecioAlquiler; precio: Centimos } {
  const especial =
    clienteId === null
      ? undefined
      : preciosEspeciales.find((p) => p.clienteId === clienteId && p.habitacionId === habitacion.id);
  return especial === undefined
    ? { origenPrecio: "LISTA", precio: habitacion.precioBase }
    : { origenPrecio: "PRECIO_ESPECIAL", precio: especial.precio };
}

export interface CotizacionIngreso extends Cotizacion {
  origenPrecio: OrigenPrecioAlquiler;
  precioHabitacion: Centimos;
  horasAdicionalesAlIngreso: number;
}

export interface DatosCotizacionIngreso {
  habitacion: Habitacion;
  clienteId: Id | null;
  preciosEspeciales: readonly PrecioEspecialCliente[];
  /** Configuración vigente en este momento: se copia al alquiler (RN-43). */
  parametros: ParametrosTiempoPrecio;
  horasAdicionalesAlIngreso: number;
}

/**
 * Total de un ingreso: precio de la habitación + horas pagadas al ingreso × precio de hora adicional
 * (RN-08 caso a, RN-10, RF-64). Ej. T-16: 30.00 + 2 × 8.00 = 46.00.
 * Las descripciones nunca incluyen datos del cliente (RN-38).
 */
export function cotizarIngreso(datos: DatosCotizacionIngreso): CotizacionIngreso {
  const { habitacion, parametros, horasAdicionalesAlIngreso } = datos;
  if (!Number.isSafeInteger(horasAdicionalesAlIngreso) || horasAdicionalesAlIngreso < 0) {
    throw new RangeError(`Horas adicionales al ingreso inválidas: ${horasAdicionalesAlIngreso}`);
  }
  const { origenPrecio, precio } = resolverPrecioHabitacion(habitacion, datos.clienteId, datos.preciosEspeciales);

  const lineas = [
    linea("BASE_HABITACION", `Habitación ${habitacion.numero} — ${parametros.horasBase} horas`, UNA, precio),
  ];
  if (horasAdicionalesAlIngreso > 0) {
    lineas.push(
      linea("HORA_ADICIONAL", "Horas adicionales", horasAdicionalesAlIngreso * UNA, parametros.precioHoraAdicional),
    );
  }
  return {
    origenPrecio,
    precioHabitacion: precio,
    horasAdicionalesAlIngreso,
    lineas,
    total: sumar(lineas),
    ajustePuntual: null,
  };
}

/**
 * Una hora adicional al precio copiado al ingreso del alquiler (RN-09, RN-10, RN-43).
 * No depende del precio de la habitación ni del precio especial del cliente.
 */
export function cotizarHoraAdicional(alquiler: Pick<Alquiler, "parametrosAplicados">, horas = 1): Cotizacion {
  asegurarHoras(horas);
  const descripcion = horas === 1 ? "Hora adicional" : "Horas adicionales";
  const lineas = [linea("HORA_ADICIONAL", descripcion, horas * UNA, alquiler.parametrosAplicados.precioHoraAdicional)];
  return { lineas, total: sumar(lineas), ajustePuntual: null };
}

/** Horas que se cobran de una vez (decisión 39 de contracts). */
export function asegurarHoras(horas: number): void {
  if (!Number.isSafeInteger(horas) || horas < 1 || horas > 24) {
    throw new RangeError(`Horas adicionales inválidas: ${horas}`);
  }
}

/** Hasta dónde puede bajar un ajuste y si exige motivo. Sin regla: RN-18, solo al alza y con motivo. */
export interface ReglaAjuste {
  minimo: Centimos;
  motivoObligatorio: boolean;
}

/**
 * Mínimo del ajuste de un ingreso: el precio de la habitación. Las horas pagadas al ingreso tienen precio libre
 * (decisión 39 de contracts), la habitación no.
 */
export function reglaAjusteIngreso(cotizacion: Cotizacion): ReglaAjuste {
  const base = cotizacion.lineas.find((l) => l.tipo === "BASE_HABITACION");
  return { minimo: base?.importe ?? cotizacion.total, motivoObligatorio: false };
}

/** Las horas adicionales en una habitación ocupada tienen precio libre y motivo opcional (decisión 39). */
export const REGLA_AJUSTE_HORAS: ReglaAjuste = { minimo: 0, motivoObligatorio: false };

/**
 * Ajuste puntual del cajero (RN-17, RN-18, RN-19, RF-19, RF-20). Por defecto solo al alza y con motivo; las horas
 * adicionales pasan su propia regla (decisión 39 de contracts).
 * Devuelve una cotización nueva; la original no cambia y nada queda guardado como regla.
 */
export function aplicarAjustePuntual(
  cotizacion: Cotizacion,
  montoAjustado: number,
  motivo: string | null,
  regla: ReglaAjuste = { minimo: cotizacion.total, motivoObligatorio: true },
): Cotizacion {
  if (cotizacion.ajustePuntual !== null) {
    throw new RangeError("La cotización ya tiene un ajuste puntual.");
  }
  const motivoLimpio = regla.motivoObligatorio ? motivoRequerido(motivo) : motivo?.trim() || null;
  asegurarCentimos(montoAjustado, "montoAjustado");
  if (montoAjustado < regla.minimo) throw new ErrorNegocio("ADJUSTMENT_BELOW_MINIMUM");

  const diferencia = montoAjustado - cotizacion.total;
  return {
    lineas: [...cotizacion.lineas, linea("AJUSTE_PUNTUAL", "Ajuste", UNA, diferencia)],
    total: montoAjustado,
    ajustePuntual: { montoOriginal: cotizacion.total, montoAjustado, motivo: motivoLimpio },
  };
}

/** Precio de un producto según el comprador (RN-20). */
export function precioProducto(producto: Producto, esHuesped: boolean): Centimos {
  return esHuesped ? producto.precioHuesped : producto.precioPublico;
}

export interface ItemVenta {
  producto: Producto;
  /** En milésimas de la unidad del producto (decisión 31 de contracts). */
  cantidad: number;
}

/**
 * Texto de la línea de un producto: su nombre, y su unidad entre paréntesis si no se vende por unidad, porque la
 * línea del ticket no guarda la unidad ("Cable mellizo (m)").
 */
export function descripcionProducto(producto: Producto): string {
  const abreviatura = abreviaturaUnidad(producto.unidad);
  return abreviatura === "" ? producto.nombre : `${producto.nombre} (${abreviatura})`;
}

/**
 * Venta de tienda (RN-20, RN-22, RN-24, RF-21, RF-22).
 * `esHuesped` lo indica el cajero de forma explícita; nadie lo infiere, porque la tienda no conoce
 * alquileres (RES-02). Asociar la venta a una habitación es opcional.
 */
export function cotizarVenta(items: readonly ItemVenta[], esHuesped: boolean): Cotizacion {
  if (items.length === 0) throw new RangeError("Una venta tiene al menos un producto.");
  const lineas = items.map(({ producto, cantidad }) => {
    asegurarCantidadDeProducto(producto, cantidad);
    return linea("PRODUCTO", descripcionProducto(producto), cantidad, precioProducto(producto, esHuesped), producto.id);
  });
  return { lineas, total: sumar(lineas), ajustePuntual: null };
}
