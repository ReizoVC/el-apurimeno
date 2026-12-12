import {
  AlquilerSchema,
  CategoriaProductoSchema,
  ClienteSchema,
  CodigoAutorizacionSchema,
  ConfiguracionGlobalSchema,
  HabitacionSchema,
  HoraAdicionalSchema,
  MetodoPagoSchema,
  MovimientoCajaSchema,
  MovimientoInventarioSchema,
  ParametrosTiempoPrecioSchema,
  PermisoSchema,
  PrecioEspecialClienteSchema,
  ProductoSchema,
  RangoSchema,
  RegistroAuditoriaSchema,
  TicketSchema,
  TrabajoImpresionSchema,
  TurnoSchema,
  UsuarioSchema,
  type Alquiler,
  type CategoriaProducto,
  type Cliente,
  type CodigoAutorizacion,
  type ConfiguracionGlobal,
  type Habitacion,
  type HoraAdicional,
  type MetodoPago,
  type MovimientoCaja,
  type MovimientoInventario,
  type ParametrosTiempoPrecio,
  type PrecioEspecialCliente,
  type Producto,
  type Rango,
  type RegistroAuditoria,
  type Ticket,
  type TrabajoImpresion,
  type Turno,
  type Usuario,
} from "@apurimeno/contracts";
import type * as Db from "./generated/prisma/client.js";
import { Prisma } from "./generated/prisma/client.js";

// Convierte entre filas de Prisma y objetos del contrato. Cada salida se valida con su esquema:
// una fila que no cumple el contrato es un defecto y se detecta aquí, no en el cliente.

function iso(fecha: Date): string {
  return fecha.toISOString();
}

function isoONulo(fecha: Date | null): string | null {
  return fecha === null ? null : fecha.toISOString();
}

export function fecha(valor: string): Date {
  return new Date(valor);
}

export function fechaONula(valor: string | null): Date | null {
  return valor === null ? null : new Date(valor);
}

/** Json nulo en Prisma se escribe con DbNull, no con `null`. */
export function jsonONulo(valor: object | null): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return valor === null ? Prisma.DbNull : (valor as Prisma.InputJsonValue);
}

export function aHabitacion(fila: Db.Habitacion): Habitacion {
  return HabitacionSchema.parse({
    id: fila.id,
    numero: fila.numero,
    descripcion: fila.descripcion,
    precioBase: fila.precioBase,
    estado: fila.estado,
  });
}

export function aParametros(valor: unknown): ParametrosTiempoPrecio {
  return ParametrosTiempoPrecioSchema.parse(valor);
}

export function aAlquiler(fila: Db.Alquiler): Alquiler {
  return AlquilerSchema.parse({
    id: fila.id,
    habitacionId: fila.habitacionId,
    clienteId: fila.clienteId,
    turnoId: fila.turnoId,
    estado: fila.estado,
    ingresoEn: iso(fila.ingresoEn),
    salidaProgramadaEn: iso(fila.salidaProgramadaEn),
    cortesiaConsumida: fila.cortesiaConsumida,
    origenPrecio: fila.origenPrecio,
    precioHabitacionAplicado: fila.precioHabitacionAplicado,
    horasAdicionalesAlIngreso: fila.horasAdicionalesAlIngreso,
    parametrosAplicados: fila.parametrosAplicados,
    cerradoEn: isoONulo(fila.cerradoEn),
    cerradoPorId: fila.cerradoPorId,
    salidaSinPago: fila.salidaSinPago,
    motivoSalidaSinPago: fila.motivoSalidaSinPago,
  });
}

export function datosAlquiler(a: Alquiler) {
  return {
    ...a,
    ingresoEn: fecha(a.ingresoEn),
    salidaProgramadaEn: fecha(a.salidaProgramadaEn),
    cerradoEn: fechaONula(a.cerradoEn),
    parametrosAplicados: a.parametrosAplicados,
  };
}

export function aHoraAdicional(fila: Db.HoraAdicional): HoraAdicional {
  return HoraAdicionalSchema.parse({
    id: fila.id,
    alquilerId: fila.alquilerId,
    ticketId: fila.ticketId,
    tipo: fila.tipo,
    salidaAnterior: iso(fila.salidaAnterior),
    salidaNueva: iso(fila.salidaNueva),
    creadoPorId: fila.creadoPorId,
    creadoEn: iso(fila.creadoEn),
  });
}

export function aTurno(fila: Db.Turno): Turno {
  return TurnoSchema.parse({
    id: fila.id,
    usuarioId: fila.usuarioId,
    estado: fila.estado,
    abiertoEn: iso(fila.abiertoEn),
    efectivoInicial: fila.efectivoInicial,
    cerradoEn: isoONulo(fila.cerradoEn),
    cerradoPorId: fila.cerradoPorId,
    cierreForzado: fila.cierreForzado,
    efectivoContado: fila.efectivoContado,
    efectivoEsperado: fila.efectivoEsperado,
    diferencia: fila.diferencia,
    comentarioCierre: fila.comentarioCierre,
  });
}

export function datosTurno(t: Turno) {
  return { ...t, abiertoEn: fecha(t.abiertoEn), cerradoEn: fechaONula(t.cerradoEn) };
}

export type FilaTicket = Db.Ticket & { lineas: Db.LineaTicket[]; pagos: Db.Pago[] };

export const INCLUIR_TICKET = {
  lineas: { orderBy: { posicion: "asc" } },
  pagos: { orderBy: { posicion: "asc" } },
} as const;

export function aTicket(fila: FilaTicket): Ticket {
  return TicketSchema.parse({
    id: fila.id,
    numero: fila.numero,
    tipo: fila.tipo,
    origen: fila.origen,
    estado: fila.estado,
    turnoId: fila.turnoId,
    alquilerId: fila.alquilerId,
    habitacionReferenciaId: fila.habitacionReferenciaId,
    ticketOriginalId: fila.ticketOriginalId,
    total: fila.total,
    ajustePuntual: fila.ajustePuntual,
    anulacion: fila.anulacion,
    lineas: fila.lineas.map((l) => ({
      id: l.id,
      tipo: l.tipo,
      descripcion: l.descripcion,
      cantidad: l.cantidad,
      precioUnitario: l.precioUnitario,
      importe: l.importe,
      productoId: l.productoId,
    })),
    pagos: fila.pagos.map((p) => ({
      id: p.id,
      metodoPagoId: p.metodoPagoId,
      monto: p.monto,
      referencia: p.referencia,
      montoRecibido: p.montoRecibido,
      vuelto: p.vuelto,
    })),
    creadoPorId: fila.creadoPorId,
    creadoEn: iso(fila.creadoEn),
  });
}

/** Datos para crear un ticket con sus líneas y pagos, en el orden del contrato. */
export function datosTicket(t: Ticket, claveIdempotencia: string | null): Prisma.TicketUncheckedCreateInput {
  return {
    id: t.id,
    numero: t.numero,
    tipo: t.tipo,
    origen: t.origen,
    estado: t.estado,
    turnoId: t.turnoId,
    alquilerId: t.alquilerId,
    habitacionReferenciaId: t.habitacionReferenciaId,
    ticketOriginalId: t.ticketOriginalId,
    total: t.total,
    ajustePuntual: jsonONulo(t.ajustePuntual),
    anulacion: jsonONulo(t.anulacion),
    creadoPorId: t.creadoPorId,
    creadoEn: fecha(t.creadoEn),
    claveIdempotencia,
    lineas: { create: t.lineas.map((l, posicion) => ({ ...l, posicion })) },
    pagos: { create: t.pagos.map((p, posicion) => ({ ...p, posicion })) },
  };
}

export function aMetodoPago(fila: Db.MetodoPago): MetodoPago {
  return MetodoPagoSchema.parse({
    id: fila.id,
    nombre: fila.nombre,
    afectaCaja: fila.afectaCaja,
    requiereReferencia: fila.requiereReferencia,
    activo: fila.activo,
  });
}

/**
 * `verCosto` en false oculta el costo (null): quien solo vende no ve cuánto paga el negocio (decisión 31). Dentro
 * del servidor, para calcular, se usa siempre con el costo.
 */
export function aProducto(fila: Db.Producto, verCosto = true): Producto {
  return ProductoSchema.parse({
    id: fila.id,
    categoriaId: fila.categoriaId,
    nombre: fila.nombre,
    sku: fila.sku,
    codigoBarras: fila.codigoBarras,
    unidad: fila.unidad,
    precioHuesped: fila.precioHuesped,
    precioPublico: fila.precioPublico,
    costo: verCosto ? fila.costo : null,
    controlaStock: fila.controlaStock,
    stock: fila.stock,
    stockMinimo: fila.stockMinimo,
    stockOptimo: fila.stockOptimo,
    activo: fila.activo,
  });
}

export type FilaUsuario = Db.Usuario & {
  rangos: (Db.UsuarioRango & { rango: Db.Rango & { permisos: Db.RangoPermiso[] } })[];
};

export const INCLUIR_USUARIO = { rangos: { include: { rango: { include: { permisos: true } } } } } as const;

/** El hash de la contraseña no forma parte del contrato: `UsuarioSchema` es estricto y lo rechazaría. */
export function aUsuario(fila: FilaUsuario): Usuario {
  return UsuarioSchema.parse({
    id: fila.id,
    nombreUsuario: fila.nombreUsuario,
    activo: fila.activo,
    rangoIds: fila.rangos.map((r) => r.rangoId),
  });
}

export function aRango(fila: Db.Rango & { permisos: Db.RangoPermiso[] }): Rango {
  return RangoSchema.parse({
    id: fila.id,
    nombre: fila.nombre,
    permisos: fila.permisos.map((p) => PermisoSchema.parse(p.permiso)),
  });
}

export function aRangos(fila: FilaUsuario): Rango[] {
  return fila.rangos.map((r) => aRango(r.rango));
}

export function aCliente(fila: Db.Cliente): Cliente {
  const veto =
    fila.vetoMotivo === null || fila.vetadoEn === null || fila.vetadoPorId === null
      ? null
      : { motivo: fila.vetoMotivo, vetadoEn: iso(fila.vetadoEn), vetadoPorId: fila.vetadoPorId };
  return ClienteSchema.parse({ id: fila.id, documento: fila.documento, nombre: fila.nombre, veto });
}

export function aPrecioEspecial(fila: Db.PrecioEspecialCliente): PrecioEspecialCliente {
  return PrecioEspecialClienteSchema.parse({
    id: fila.id,
    clienteId: fila.clienteId,
    habitacionId: fila.habitacionId,
    precio: fila.precio,
    creadoPorId: fila.creadoPorId,
    creadoEn: iso(fila.creadoEn),
  });
}

export function aMovimientoCaja(fila: Db.MovimientoCaja): MovimientoCaja {
  return MovimientoCajaSchema.parse({
    id: fila.id,
    turnoId: fila.turnoId,
    tipo: fila.tipo,
    monto: fila.monto,
    motivo: fila.motivo,
    creadoPorId: fila.creadoPorId,
    creadoEn: iso(fila.creadoEn),
  });
}

export function aCategoria(fila: Db.CategoriaProducto): CategoriaProducto {
  return CategoriaProductoSchema.parse({ id: fila.id, nombre: fila.nombre });
}

export function aMovimientoInventario(fila: Db.MovimientoInventario): MovimientoInventario {
  return MovimientoInventarioSchema.parse({
    id: fila.id,
    productoId: fila.productoId,
    tipo: fila.tipo,
    cantidad: fila.cantidad,
    ticketId: fila.ticketId,
    motivoSalida: fila.motivoSalida,
    motivo: fila.motivo,
    creadoPorId: fila.creadoPorId,
    creadoEn: iso(fila.creadoEn),
  });
}

/**
 * Dentro del servidor, `codigo` lleva el HMAC guardado, no el código en claro: `validarCodigoAutorizacion`
 * del dominio compara por igualdad, así que se le pasa también el HMAC de lo que ingresó el cajero.
 * Este objeto nunca sale en una respuesta.
 */
export function aCodigoAutorizacion(fila: Db.CodigoAutorizacion): CodigoAutorizacion {
  return CodigoAutorizacionSchema.parse({
    id: fila.id,
    codigo: fila.codigoHash,
    operacion: fila.operacion,
    generadoPorId: fila.generadoPorId,
    generadoEn: iso(fila.generadoEn),
    expiraEn: iso(fila.expiraEn),
    usadoEn: isoONulo(fila.usadoEn),
    usadoPorId: fila.usadoPorId,
    ticketId: fila.ticketId,
    turnoId: fila.turnoId,
  });
}

export function aConfiguracion(fila: Db.ConfiguracionGlobal): ConfiguracionGlobal {
  return ConfiguracionGlobalSchema.parse({
    parametrosAlquiler: fila.parametrosAlquiler,
    comprobante: fila.comprobante,
    impresora: fila.impresora,
    permitirStockNegativo: fila.permitirStockNegativo,
    minutosVigenciaCodigoAutorizacion: fila.minutosVigenciaCodigoAutorizacion,
  });
}

export function aRegistroAuditoria(fila: Db.RegistroAuditoria): RegistroAuditoria {
  return RegistroAuditoriaSchema.parse({
    id: fila.id,
    ocurridoEn: iso(fila.ocurridoEn),
    usuarioId: fila.usuarioId,
    accion: fila.accion,
    tipoEntidad: fila.tipoEntidad,
    entidadId: fila.entidadId,
    valorPrevio: fila.valorPrevio,
    valorNuevo: fila.valorNuevo,
    motivo: fila.motivo,
  });
}

export function aTrabajoImpresion(fila: Db.TrabajoImpresion): TrabajoImpresion {
  return TrabajoImpresionSchema.parse({
    id: fila.id,
    ticketId: fila.ticketId,
    estado: fila.estado,
    esCopia: fila.esCopia,
    creadoEn: iso(fila.creadoEn),
  });
}
