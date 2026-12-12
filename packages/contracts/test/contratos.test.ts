import { describe, expect, it } from "vitest";
import {
  EstadoActualizacionSchema,
  InstalarActualizacionEntradaSchema,
  SaludRespuestaSchema,
  CausaFallaImpresoraSchema,
  CodigoAutorizacionSchema,
  EstadoImpresoraSchema,
  LogoComprobanteSchema,
  MENSAJE_FALLA_IMPRESORA,
  AlquilerSchema,
  ClienteEntradaSchema,
  ClienteSchema,
  CrearUsuarioEntradaSchema,
  EditarUsuarioEntradaSchema,
  HabitacionEntradaSchema,
  MovimientoCajaEntradaSchema,
  RangoEntradaSchema,
  ReportarMantenimientoEntradaSchema,
  ConfiguracionGlobalSchema,
  HoraAdicionalSchema,
  MovimientoCajaSchema,
  MovimientoInventarioSchema,
  PERMISOS,
  PARAMETROS_TIEMPO_PRECIO_INICIALES,
  PeriodoConsultaSchema,
  ProductoEntradaSchema,
  ReposicionEntradaSchema,
  ProductoSchema,
  RANGOS_INICIALES,
  RegistrarIngresoEntradaSchema,
  RegistrarVentaEntradaSchema,
  RegistroAuditoriaSchema,
  TRANSICIONES_HABITACION,
  TicketSchema,
  TurnoSchema,
  UsuarioSchema,
  esTransicionValida,
  importeDeLinea,
  type Alquiler,
  type ConfiguracionGlobal,
  type Ticket,
} from "../src/index.js";

const EFECTIVO = "metodo-efectivo";

// T-16: habitación de S/ 30.00 con 2 horas pagadas al ingreso → S/ 46.00.
function ticketIngresoT16(): Ticket {
  return {
    id: "ticket-1",
    numero: 1,
    tipo: "COBRO",
    origen: "INGRESO_ALQUILER",
    estado: "EMITIDO",
    turnoId: "turno-1",
    alquilerId: "alquiler-1",
    habitacionReferenciaId: null,
    ticketOriginalId: null,
    total: 4600,
    ajustePuntual: null,
    anulacion: null,
    lineas: [
      { id: "l1", tipo: "BASE_HABITACION", descripcion: "Habitación 205 — 8 horas", cantidad: 1000, precioUnitario: 3000, importe: 3000, productoId: null },
      { id: "l2", tipo: "HORA_ADICIONAL", descripcion: "Hora adicional", cantidad: 2000, precioUnitario: 800, importe: 1600, productoId: null },
    ],
    pagos: [{ id: "p1", metodoPagoId: EFECTIVO, monto: 4600, referencia: null, montoRecibido: 5000, vuelto: 400 }],
    creadoPorId: "cajero-1",
    creadoEn: "2026-09-23T19:00:00.000Z",
  };
}

// T-10: ajuste puntual de S/ 30.00 a S/ 40.00 con motivo.
function ticketConAjusteT10(): Ticket {
  return {
    ...ticketIngresoT16(),
    total: 4000,
    ajustePuntual: { montoOriginal: 3000, montoAjustado: 4000, motivo: "cliente ingresó solo" },
    lineas: [
      { id: "l1", tipo: "BASE_HABITACION", descripcion: "Habitación 205 — 8 horas", cantidad: 1000, precioUnitario: 3000, importe: 3000, productoId: null },
      { id: "l2", tipo: "AJUSTE_PUNTUAL", descripcion: "Ajuste", cantidad: 1000, precioUnitario: 1000, importe: 1000, productoId: null },
    ],
    pagos: [{ id: "p1", metodoPagoId: EFECTIVO, monto: 4000, referencia: null, montoRecibido: null, vuelto: null }],
  };
}

function alquilerAbierto(): Alquiler {
  return {
    id: "alquiler-1",
    habitacionId: "hab-205",
    clienteId: null,
    turnoId: "turno-1",
    estado: "ABIERTO",
    ingresoEn: "2026-09-23T19:00:00.000Z",
    salidaProgramadaEn: "2026-09-24T05:00:00.000Z",
    cortesiaConsumida: false,
    origenPrecio: "LISTA",
    precioHabitacionAplicado: 3000,
    horasAdicionalesAlIngreso: 2,
    parametrosAplicados: PARAMETROS_TIEMPO_PRECIO_INICIALES,
    cerradoEn: null,
    cerradoPorId: null,
    salidaSinPago: false,
    motivoSalidaSinPago: null,
  };
}

function configuracion(): ConfiguracionGlobal {
  return {
    parametrosAlquiler: PARAMETROS_TIEMPO_PRECIO_INICIALES,
    comprobante: {
      nombreNegocio: "El Apurimeño",
      datosAdicionales: "Gracias por su preferencia.",
      leyenda: "Documento interno sin valor tributario.",
    },
    impresora: { anchoPapelMm: 80, conexion: "USB" },
    permitirStockNegativo: false,
    minutosVigenciaCodigoAutorizacion: 5,
  };
}

describe("Ticket", () => {
  it("acepta el ingreso con horas pagadas al ingreso (T-16)", () => {
    expect(TicketSchema.safeParse(ticketIngresoT16()).success).toBe(true);
  });

  it("rechaza un total que no es la suma de las líneas", () => {
    expect(TicketSchema.safeParse({ ...ticketIngresoT16(), total: 3000 }).success).toBe(false);
  });

  it("rechaza pagos que no suman el total", () => {
    const t = ticketIngresoT16();
    t.pagos = [{ id: "p1", metodoPagoId: EFECTIVO, monto: 4000, referencia: null, montoRecibido: null, vuelto: null }];
    expect(TicketSchema.safeParse(t).success).toBe(false);
  });

  it("rechaza un monto recibido insuficiente (PAYMENT_INSUFFICIENT)", () => {
    const t = ticketIngresoT16();
    t.pagos = [{ id: "p1", metodoPagoId: EFECTIVO, monto: 4600, referencia: null, montoRecibido: 4000, vuelto: 0 }];
    expect(TicketSchema.safeParse(t).success).toBe(false);
  });

  it("acepta un ajuste puntual al alza (T-10)", () => {
    expect(TicketSchema.safeParse(ticketConAjusteT10()).success).toBe(true);
  });

  it("rechaza un ajuste por debajo del mínimo (T-11, RN-18)", () => {
    const t = ticketConAjusteT10();
    t.ajustePuntual = { montoOriginal: 3000, montoAjustado: 2500, motivo: "descuento" };
    expect(TicketSchema.safeParse(t).success).toBe(false);
  });

  it("rechaza una línea de ajuste sin su detalle", () => {
    expect(TicketSchema.safeParse({ ...ticketConAjusteT10(), ajustePuntual: null }).success).toBe(false);
  });

  it("acepta un ticket compensatorio por el importe inverso (RF-29)", () => {
    const original = ticketIngresoT16();
    const compensatorio: Ticket = {
      ...original,
      id: "ticket-2",
      numero: 2,
      tipo: "COMPENSATORIO",
      ticketOriginalId: original.id,
      total: -4600,
      anulacion: { motivo: "habitación incorrecta", codigoAutorizacionId: null },
      lineas: original.lineas.map((l) => ({ ...l, precioUnitario: -l.precioUnitario, importe: -l.importe })),
      pagos: [{ id: "p2", metodoPagoId: EFECTIVO, monto: -4600, referencia: null, montoRecibido: null, vuelto: null }],
    };
    expect(TicketSchema.safeParse(compensatorio).success).toBe(true);
    expect(TicketSchema.safeParse({ ...compensatorio, anulacion: null }).success).toBe(false);
    expect(TicketSchema.safeParse({ ...compensatorio, estado: "ANULADO" }).success).toBe(false);
  });

  it("no permite que una venta de tienda referencie un alquiler (RES-02)", () => {
    const venta: Ticket = {
      ...ticketIngresoT16(),
      origen: "VENTA_TIENDA",
      alquilerId: null,
      habitacionReferenciaId: "hab-107",
      total: 600,
      lineas: [{ id: "l1", tipo: "PRODUCTO", descripcion: "Gaseosa x 2", cantidad: 2000, precioUnitario: 300, importe: 600, productoId: "prod-1" }],
      pagos: [{ id: "p1", metodoPagoId: EFECTIVO, monto: 600, referencia: null, montoRecibido: null, vuelto: null }],
    };
    expect(TicketSchema.safeParse(venta).success).toBe(true);
    expect(TicketSchema.safeParse({ ...venta, alquilerId: "alquiler-1" }).success).toBe(false);
  });

  it("rechaza campos que no están en el contrato", () => {
    expect(TicketSchema.safeParse({ ...ticketIngresoT16(), nombreCliente: "Juan" }).success).toBe(false);
  });
});

describe("Alquiler", () => {
  it("acepta un alquiler abierto con 8 + 2 horas", () => {
    expect(AlquilerSchema.safeParse(alquilerAbierto()).success).toBe(true);
  });

  it("no guarda el estado temporal (RN-11)", () => {
    expect(AlquilerSchema.safeParse({ ...alquilerAbierto(), estadoTemporal: "EN_CORTESIA" }).success).toBe(false);
  });

  it("rechaza una salida programada menor a las horas pagadas al ingreso", () => {
    expect(AlquilerSchema.safeParse({ ...alquilerAbierto(), salidaProgramadaEn: "2026-09-24T03:00:00.000Z" }).success).toBe(false);
  });

  it("exige cliente identificado para un precio especial (RN-14)", () => {
    expect(AlquilerSchema.safeParse({ ...alquilerAbierto(), origenPrecio: "PRECIO_ESPECIAL" }).success).toBe(false);
  });

  it("exige motivo en una salida sin pago (CU-07)", () => {
    const cerrado: Alquiler = {
      ...alquilerAbierto(),
      estado: "CERRADO",
      cerradoEn: "2026-09-24T06:00:00.000Z",
      cerradoPorId: "cajero-1",
      salidaSinPago: true,
      motivoSalidaSinPago: "cliente se retiró sin avisar",
    };
    expect(AlquilerSchema.safeParse(cerrado).success).toBe(true);
    expect(AlquilerSchema.safeParse({ ...cerrado, motivoSalidaSinPago: "   " }).success).toBe(false);
    expect(AlquilerSchema.safeParse({ ...cerrado, motivoSalidaSinPago: null }).success).toBe(false);
  });
});

describe("HoraAdicional (RF-10)", () => {
  const base = {
    id: "h1",
    alquilerId: "alquiler-1",
    ticketId: "ticket-3",
    salidaAnterior: "2026-09-23T21:00:00.000Z",
    creadoPorId: "cajero-1",
  };

  it("extensión anticipada: salida 16:00 → 17:00", () => {
    const h = { ...base, tipo: "EXTENSION_ANTICIPADA", creadoEn: "2026-09-23T20:30:00.000Z", salidaNueva: "2026-09-23T22:00:00.000Z" };
    expect(HoraAdicionalSchema.safeParse(h).success).toBe(true);
  });

  it("pagada en cortesía (16:10): es extensión anticipada, 16:00 → 17:00 (README, decisión 13)", () => {
    const h = { ...base, tipo: "EXTENSION_ANTICIPADA", creadoEn: "2026-09-23T21:10:00.000Z", salidaNueva: "2026-09-23T22:00:00.000Z" };
    expect(HoraAdicionalSchema.safeParse(h).success).toBe(true);
    expect(HoraAdicionalSchema.safeParse({ ...h, salidaNueva: "2026-09-23T22:10:00.000Z" }).success).toBe(false);
  });

  it("liquidación de sobretiempo: pago 16:20 → salida 17:20, no 17:00", () => {
    const h = { ...base, tipo: "LIQUIDACION_SOBRETIEMPO", creadoEn: "2026-09-23T21:20:00.000Z", salidaNueva: "2026-09-23T22:20:00.000Z" };
    expect(HoraAdicionalSchema.safeParse(h).success).toBe(true);
    expect(HoraAdicionalSchema.safeParse({ ...h, salidaNueva: "2026-09-23T22:00:00.000Z" }).success).toBe(false);
  });
});

describe("Turno y caja", () => {
  const cerrado = {
    id: "turno-1",
    usuarioId: "cajero-1",
    estado: "CERRADO",
    abiertoEn: "2026-09-23T12:00:00.000Z",
    efectivoInicial: 5000,
    cerradoEn: "2026-09-24T00:00:00.000Z",
    cerradoPorId: "cajero-1",
    cierreForzado: false,
    efectivoContado: 33500,
    efectivoEsperado: 34000,
    diferencia: -500,
    comentarioCierre: "faltó cambio de una venta",
  };

  it("registra una diferencia de −S/ 5.00 (escenario 31.4)", () => {
    expect(TurnoSchema.safeParse(cerrado).success).toBe(true);
    expect(TurnoSchema.safeParse({ ...cerrado, diferencia: 500 }).success).toBe(false);
  });

  it("un cierre con diferencia exige comentario; sin diferencia es opcional (decisión 15)", () => {
    expect(TurnoSchema.safeParse({ ...cerrado, comentarioCierre: null }).success).toBe(false);
    const cuadrado = { ...cerrado, efectivoContado: 34000, diferencia: 0, comentarioCierre: null };
    expect(TurnoSchema.safeParse(cuadrado).success).toBe(true);
  });

  it("no expone el efectivo esperado con el turno abierto (RN-34)", () => {
    const abierto = { ...cerrado, estado: "ABIERTO", cerradoEn: null, cerradoPorId: null, efectivoContado: null, diferencia: null, comentarioCierre: null };
    expect(TurnoSchema.safeParse(abierto).success).toBe(false);
    expect(TurnoSchema.safeParse({ ...abierto, efectivoEsperado: null }).success).toBe(true);
  });

  it("un cierre forzado lo hace otro usuario (CU-20)", () => {
    expect(TurnoSchema.safeParse({ ...cerrado, cierreForzado: true }).success).toBe(false);
    expect(TurnoSchema.safeParse({ ...cerrado, cierreForzado: true, cerradoPorId: "admin-1" }).success).toBe(true);
  });

  it("un movimiento de caja exige motivo y monto positivo (RF-42)", () => {
    const m = { id: "m1", turnoId: "turno-1", tipo: "RETIRO", monto: 2000, motivo: "gasto menor", creadoPorId: "cajero-1", creadoEn: "2026-09-23T15:00:00.000Z" };
    expect(MovimientoCajaSchema.safeParse(m).success).toBe(true);
    expect(MovimientoCajaSchema.safeParse({ ...m, motivo: "" }).success).toBe(false);
    expect(MovimientoCajaSchema.safeParse({ ...m, monto: 0 }).success).toBe(false);
  });
});

describe("Tienda", () => {
  it("un producto tiene código de barras opcional", () => {
    const p = {
      id: "prod-1",
      categoriaId: "cat-bebidas",
      nombre: "Gaseosa 500 ml",
      sku: "10001",
      codigoBarras: "7751271001234",
      unidad: "UNIDAD",
      precioHuesped: 300,
      precioPublico: 350,
      costo: 200,
      controlaStock: true,
      stock: 10_000,
      stockMinimo: 6000,
      stockOptimo: 24_000,
      activo: true,
    };
    expect(ProductoSchema.safeParse(p).success).toBe(true);
    expect(ProductoSchema.safeParse({ ...p, codigoBarras: null }).success).toBe(true);
    expect(ProductoSchema.safeParse({ ...p, codigoBarras: "" }).success).toBe(false);
    const sinCampo: Record<string, unknown> = { ...p };
    delete sinCampo["codigoBarras"];
    expect(ProductoSchema.safeParse(sinCampo).success).toBe(false);
  });

  it("la ficha lleva SKU, unidad, costo y mínimos; el óptimo no baja del mínimo (decisión 31)", () => {
    const p = {
      id: "prod-2", categoriaId: "cat-ferreteria", nombre: "Cable mellizo", sku: null, codigoBarras: null, unidad: "METRO",
      precioHuesped: 300, precioPublico: 300, costo: null, controlaStock: true, stock: 12_500, stockMinimo: null, stockOptimo: null, activo: true,
    };
    expect(ProductoSchema.safeParse(p).success).toBe(true);
    expect(ProductoSchema.safeParse({ ...p, unidad: "CAJA" }).success).toBe(false);
    expect(ProductoSchema.safeParse({ ...p, stockMinimo: 5000, stockOptimo: 4000 }).success).toBe(false);
    expect(ProductoSchema.safeParse({ ...p, stock: 12.5 }).success).toBe(false);
  });

  it("una venta descuenta stock y referencia su ticket", () => {
    const m = { id: "mi1", productoId: "prod-1", tipo: "VENTA", cantidad: -3000, ticketId: "ticket-9", motivoSalida: null, motivo: null, creadoPorId: "cajero-1", creadoEn: "2026-09-23T15:00:00.000Z" };
    expect(MovimientoInventarioSchema.safeParse(m).success).toBe(true);
    expect(MovimientoInventarioSchema.safeParse({ ...m, cantidad: 3000 }).success).toBe(false);
    expect(MovimientoInventarioSchema.safeParse({ ...m, tipo: "REPOSICION", cantidad: 10_000 }).success).toBe(false);
    expect(MovimientoInventarioSchema.safeParse({ ...m, motivo: "No lleva" }).success).toBe(false);
    expect(MovimientoInventarioSchema.safeParse({ ...m, motivoSalida: "VENCIDO" }).success).toBe(false);
  });

  it("una salida resta con su motivo fijo y sin ticket; OTRO exige detalle; un conteo admite 0 y una nota (decisiones 29 y 31)", () => {
    const m = { id: "mi1", productoId: "prod-1", tipo: "SALIDA", cantidad: -3000, ticketId: null, motivoSalida: "VENCIDO", motivo: null, creadoPorId: "admin-1", creadoEn: "2026-09-23T15:00:00.000Z" };
    expect(MovimientoInventarioSchema.safeParse(m).success).toBe(true);
    expect(MovimientoInventarioSchema.safeParse({ ...m, motivo: "Lote de agosto" }).success).toBe(true);
    expect(MovimientoInventarioSchema.safeParse({ ...m, motivoSalida: null }).success).toBe(false);
    expect(MovimientoInventarioSchema.safeParse({ ...m, motivoSalida: "OTRO" }).success).toBe(false);
    expect(MovimientoInventarioSchema.safeParse({ ...m, motivoSalida: "OTRO", motivo: "Muestra" }).success).toBe(true);
    expect(MovimientoInventarioSchema.safeParse({ ...m, cantidad: 3000 }).success).toBe(false);
    expect(MovimientoInventarioSchema.safeParse({ ...m, ticketId: "ticket-9" }).success).toBe(false);
    for (const cantidad of [-2000, 0, 2500]) {
      expect(MovimientoInventarioSchema.safeParse({ ...m, tipo: "CONTEO", cantidad, motivoSalida: null }).success).toBe(true);
    }
    expect(MovimientoInventarioSchema.safeParse({ ...m, tipo: "CONTEO", cantidad: 0, motivoSalida: null, motivo: "Nota" }).success).toBe(true);
  });

  it("el importe de una línea redondea al céntimo, con las mitades hacia afuera (decisión 31)", () => {
    expect(importeDeLinea(2500, 300)).toBe(750);
    expect(importeDeLinea(333, 250)).toBe(83);
    expect(importeDeLinea(2, 250)).toBe(1);
    expect(importeDeLinea(1, 250)).toBe(0);
    expect(importeDeLinea(2, -250)).toBe(-1);
    expect(importeDeLinea(3000, 350)).toBe(1050);
  });
});

describe("Clientes, usuarios y permisos", () => {
  it("un cliente necesita documento o nombre", () => {
    expect(ClienteSchema.safeParse({ id: "c1", documento: "12345678", nombre: null }).success).toBe(true);
    expect(ClienteSchema.safeParse({ id: "c1", documento: null, nombre: null }).success).toBe(false);
    // Decisión 35: sin `veto` se lee como no vetado; con veto, el motivo es obligatorio.
    expect(ClienteSchema.parse({ id: "c1", documento: "1", nombre: null }).veto).toBeNull();
    const veto = { motivo: "Rompió la TV", vetadoEn: "2026-12-12T18:00:00.000Z", vetadoPorId: "admin-1" };
    expect(ClienteSchema.safeParse({ id: "c1", documento: "1", nombre: null, veto }).success).toBe(true);
    expect(ClienteSchema.safeParse({ id: "c1", documento: "1", nombre: null, veto: { ...veto, motivo: "" } }).success).toBe(false);
  });

  it("las credenciales no pasan por el contrato", () => {
    const u = { id: "u1", nombreUsuario: "cajero", activo: true, rangoIds: ["rango-cajero"] };
    expect(UsuarioSchema.safeParse(u).success).toBe(true);
    expect(UsuarioSchema.safeParse({ ...u, passwordHash: "x" }).success).toBe(false);
  });

  it("el catálogo tiene los 23 permisos de §41.3 más store.manual_adjustment", () => {
    expect(PERMISOS).toHaveLength(25);
    expect(PERMISOS).toContain("store.manual_adjustment");
    expect(RANGOS_INICIALES.ADMINISTRADOR.permisos).toEqual(PERMISOS);
  });

  it("el Cajero ajusta habitaciones y tienda, pero no anula por sí mismo", () => {
    expect(RANGOS_INICIALES.CAJERO.permisos).toContain("rentals.manual_adjustment");
    expect(RANGOS_INICIALES.CAJERO.permisos).toContain("store.manual_adjustment");
    expect(RANGOS_INICIALES.CAJERO.permisos).not.toContain("tickets.void");
  });

  it("una habitación pendiente de limpieza no pasa directo a ocupada", () => {
    expect(esTransicionValida(TRANSICIONES_HABITACION, "PENDIENTE_LIMPIEZA", "OCUPADA")).toBe(false);
    expect(esTransicionValida(TRANSICIONES_HABITACION, "PENDIENTE_LIMPIEZA", "LIBRE")).toBe(true);
  });
});

describe("Auditoría y configuración", () => {
  it("una anulación auditada exige motivo", () => {
    const r = {
      id: "a1",
      ocurridoEn: "2026-09-23T15:00:00.000Z",
      usuarioId: "admin-1",
      accion: "TICKET_ANULADO",
      tipoEntidad: "TICKET",
      entidadId: "ticket-1",
      valorPrevio: { estado: "EMITIDO" },
      valorNuevo: { estado: "ANULADO" },
      motivo: null,
    };
    expect(RegistroAuditoriaSchema.safeParse(r).success).toBe(false);
    expect(RegistroAuditoriaSchema.safeParse({ ...r, motivo: "habitación incorrecta" }).success).toBe(true);
  });

  it("el comprobante no usa terminología fiscal (RN-39)", () => {
    expect(ConfiguracionGlobalSchema.safeParse(configuracion()).success).toBe(true);
    const conBoleta = configuracion();
    conBoleta.comprobante.datosAdicionales = "Boleta de venta";
    expect(ConfiguracionGlobalSchema.safeParse(conBoleta).success).toBe(false);
    const conSerie = configuracion();
    conSerie.comprobante.datosAdicionales = "B001-00000123";
    expect(ConfiguracionGlobalSchema.safeParse(conSerie).success).toBe(false);
  });
});

describe("API", () => {
  it("una venta a público no se asocia a una habitación (RN-22, RN-24)", () => {
    const venta = {
      items: [{ productoId: "prod-1", cantidadMilesimas: 2000 }],
      esHuesped: false,
      habitacionReferenciaId: null,
      ajuste: null,
      pagos: [{ metodoPagoId: "efectivo", monto: 700, montoRecibido: 1000, referencia: null }],
    };
    expect(RegistrarVentaEntradaSchema.safeParse(venta).success).toBe(true);
    // Un POS anterior a la decisión 31 envía `cantidad` en unidades: se rechaza, no vende 0,002.
    expect(RegistrarVentaEntradaSchema.safeParse({ ...venta, items: [{ productoId: "prod-1", cantidad: 2 }] }).success).toBe(false);
    expect(RegistrarVentaEntradaSchema.safeParse({ ...venta, habitacionReferenciaId: "hab-107" }).success).toBe(false);
    expect(RegistrarVentaEntradaSchema.safeParse({ ...venta, esHuesped: true, habitacionReferenciaId: "hab-107" }).success).toBe(true);
  });

  it("un ingreso exige al menos un pago y montos en céntimos", () => {
    const ingreso = { habitacionId: "hab-205", clienteId: null, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [] };
    expect(RegistrarIngresoEntradaSchema.safeParse(ingreso).success).toBe(false);
    const pago = { metodoPagoId: "efectivo", monto: 30.5, montoRecibido: null, referencia: null };
    expect(RegistrarIngresoEntradaSchema.safeParse({ ...ingreso, pagos: [pago] }).success).toBe(false);
  });
});

describe("API · tienda, anulación y reportes", () => {
  it("un periodo de reporte exige desde < hasta", () => {
    expect(PeriodoConsultaSchema.safeParse({ desde: "2026-09-23T00:00:00.000Z", hasta: "2026-09-24T00:00:00.000Z" }).success).toBe(true);
    expect(PeriodoConsultaSchema.safeParse({ desde: "2026-09-24T00:00:00.000Z", hasta: "2026-09-23T00:00:00.000Z" }).success).toBe(false);
  });

  it("una reposición exige cantidad positiva y un producto no fija su stock", () => {
    expect(ReposicionEntradaSchema.safeParse({ cantidad: 0 }).success).toBe(false);
    const producto = {
      categoriaId: "c", nombre: "Agua", sku: null, codigoBarras: null, unidad: "UNIDAD", precioHuesped: 150, precioPublico: 200,
      costo: null, controlaStock: true, stockMinimo: null, stockOptimo: null, activo: true,
    };
    expect(ProductoEntradaSchema.safeParse(producto).success).toBe(true);
    expect(ProductoEntradaSchema.safeParse({ ...producto, stock: 99 }).success).toBe(false);
  });
});

describe("API · limpieza, administración y caja", () => {
  it("un cliente nuevo necesita documento o nombre, y no trae id", () => {
    expect(ClienteEntradaSchema.safeParse({ documento: "12345678", nombre: null }).success).toBe(true);
    expect(ClienteEntradaSchema.safeParse({ documento: null, nombre: null }).success).toBe(false);
    expect(ClienteEntradaSchema.safeParse({ id: "x", documento: "1", nombre: null }).success).toBe(false);
  });

  it("el reporte de mantenimiento admite motivo nulo (RF-41: recomendado)", () => {
    expect(ReportarMantenimientoEntradaSchema.safeParse({ motivo: null }).success).toBe(true);
    expect(ReportarMantenimientoEntradaSchema.safeParse({ motivo: "  " }).success).toBe(false);
  });

  it("una habitación no fija su estado al crearse ni al editarse", () => {
    const h = { numero: "401", descripcion: null, precioBase: 3500 };
    expect(HabitacionEntradaSchema.safeParse(h).success).toBe(true);
    expect(HabitacionEntradaSchema.safeParse({ ...h, estado: "LIBRE" }).success).toBe(false);
  });

  it("usuario: contraseña mínima, al menos un rango y sin repetidos", () => {
    const u = { nombreUsuario: "maria", contrasena: "12345678", rangoIds: ["rango-cajero"] };
    expect(CrearUsuarioEntradaSchema.safeParse(u).success).toBe(true);
    expect(CrearUsuarioEntradaSchema.safeParse({ ...u, contrasena: "1234567" }).success).toBe(false);
    expect(CrearUsuarioEntradaSchema.safeParse({ ...u, rangoIds: [] }).success).toBe(false);
    expect(EditarUsuarioEntradaSchema.safeParse({ nombreUsuario: "maria", activo: false, rangoIds: ["a", "a"] }).success).toBe(false);
  });

  it("un movimiento de caja exige monto positivo (RF-42)", () => {
    expect(MovimientoCajaEntradaSchema.safeParse({ tipo: "RETIRO", monto: 5000, motivo: "pago de agua" }).success).toBe(true);
    expect(MovimientoCajaEntradaSchema.safeParse({ tipo: "RETIRO", monto: 0, motivo: "x" }).success).toBe(false);
  });
});

describe("API · rangos (CU-24)", () => {
  it("permisos del catálogo fijo, sin repetir; nombre no vacío", () => {
    expect(RangoEntradaSchema.safeParse({ nombre: "Recepción noche", permisos: ["pos.access", "sales.sell"] }).success).toBe(true);
    expect(RangoEntradaSchema.safeParse({ nombre: "X", permisos: ["pos.access", "pos.access"] }).success).toBe(false);
    expect(RangoEntradaSchema.safeParse({ nombre: "X", permisos: ["root.all"] }).success).toBe(false);
    expect(RangoEntradaSchema.safeParse({ nombre: " ", permisos: [] }).success).toBe(false);
  });
});

describe("Leyenda del comprobante (RN-39, decisión 21)", () => {
  it("es editable, pero no puede quedar vacía ni usar términos fiscales", () => {
    const con = (leyenda: string) => {
      const c = configuracion();
      c.comprobante.leyenda = leyenda;
      return ConfiguracionGlobalSchema.safeParse(c).success;
    };
    expect(con("Comprobante interno, no válido como documento tributario.")).toBe(true);
    expect(con("   ")).toBe(false);
    expect(con("Boleta de venta electrónica")).toBe(false);
    expect(con("Serie B001-00000123")).toBe(false);
  });
});

describe("CodigoAutorizacion: el uso queda sobre la entidad de su operación (decisión 25)", () => {
  const base = {
    id: "cod-1",
    codigo: "hash",
    generadoPorId: "admin-1",
    generadoEn: "2026-09-26T15:00:00.000Z",
    expiraEn: "2026-09-26T15:05:00.000Z",
    usadoEn: "2026-09-26T15:02:00.000Z",
    usadoPorId: "cajero-1",
  };

  it("anular un cobro registra el ticket; reintentar un cierre, el turno", () => {
    expect(CodigoAutorizacionSchema.safeParse({ ...base, operacion: "ANULAR_TICKET", ticketId: "t-1", turnoId: null }).success).toBe(true);
    expect(
      CodigoAutorizacionSchema.safeParse({ ...base, operacion: "REINTENTAR_CIERRE_TURNO", ticketId: null, turnoId: "turno-1" }).success,
    ).toBe(true);
  });

  it("no acepta el uso sobre la entidad equivocada ni a medias", () => {
    expect(CodigoAutorizacionSchema.safeParse({ ...base, operacion: "REINTENTAR_CIERRE_TURNO", ticketId: "t-1", turnoId: null }).success).toBe(
      false,
    );
    expect(CodigoAutorizacionSchema.safeParse({ ...base, operacion: "ANULAR_TICKET", ticketId: "t-1", turnoId: "turno-1" }).success).toBe(false);
    expect(CodigoAutorizacionSchema.safeParse({ ...base, operacion: "REINTENTAR_CIERRE_TURNO", ticketId: null, turnoId: null }).success).toBe(
      false,
    );
  });
});

describe("Falla de la impresora (RF-56, decisión 26)", () => {
  it("cada causa tiene su mensaje en español, sin códigos a la vista", () => {
    for (const causa of CausaFallaImpresoraSchema.options) {
      const mensaje = MENSAJE_FALLA_IMPRESORA[causa];
      expect(mensaje.length).toBeGreaterThan(20);
      expect(mensaje).not.toMatch(/PRINTER_|DLE|EOT|0x/);
    }
  });

  it("el estado admite una impresora sin configurar, mal configurada, lista o con una causa", () => {
    const base = { configurada: true, causa: null, comprobantesEnEspera: 0, ultimoIntento: null, problemaConfiguracion: null, problemaLogo: null };
    const conCausa = { ...base, causa: "PRINTER_OUT_OF_PAPER", comprobantesEnEspera: 2, ultimoIntento: "2026-09-29T15:00:00.000Z" };
    const malConfigurada = { ...base, configurada: false, problemaConfiguracion: "USB001 no es una ruta", problemaLogo: "No existe el archivo" };
    expect(EstadoImpresoraSchema.safeParse({ ...base, configurada: false }).success).toBe(true);
    expect(EstadoImpresoraSchema.safeParse(conCausa).success).toBe(true);
    expect(EstadoImpresoraSchema.safeParse(malConfigurada).success).toBe(true);
    // Los dos campos son obligatorios: "sin problema" es null, no un campo ausente.
    expect(EstadoImpresoraSchema.safeParse({ configurada: true, causa: null, comprobantesEnEspera: 0, ultimoIntento: null }).success).toBe(false);
    expect(EstadoImpresoraSchema.safeParse({ ...base, causa: "SIN_PAPEL" }).success).toBe(false);
    expect(EstadoImpresoraSchema.safeParse({ ...base, comprobantesEnEspera: -1 }).success).toBe(false);
  });

  it("el logotipo de la vista previa es un PNG con sus medidas en puntos, o null si no se imprime (decisión 27)", () => {
    const logo = { ancho: 224, alto: 195, pngBase64: "iVBORw0KGgo=" };
    expect(LogoComprobanteSchema.safeParse({ logo }).success).toBe(true);
    expect(LogoComprobanteSchema.safeParse({ logo: null }).success).toBe(true);
    // "Sin logotipo" es null, no un campo ausente.
    expect(LogoComprobanteSchema.safeParse({}).success).toBe(false);
    expect(LogoComprobanteSchema.safeParse({ logo: { ...logo, ancho: 0 } }).success).toBe(false);
    expect(LogoComprobanteSchema.safeParse({ logo: { ...logo, pngBase64: "" } }).success).toBe(false);
  });
});

describe("Actualización desde el Dashboard (decisión 30)", () => {
  it("una página de la versión anterior lee las respuestas de una versión nueva que agrega campos", () => {
    const estado = {
      estado: "AL_DIA",
      instalada: "0.4.0",
      disponible: null,
      ultimaRevisionEn: null,
      ultimaInstalacion: { resultado: "OK", version: "v0.4.0", mensaje: null, actualizadaEn: "2026-11-08T12:00:00.000Z", nuevo: 1 },
      nuevo: true,
    };
    expect(EstadoActualizacionSchema.parse(estado).ultimaInstalacion?.resultado).toBe("OK");
    expect(SaludRespuestaSchema.parse({ estado: "ok", versionSistema: "0.4.0", versionDisponible: null, nuevo: "x" }).versionSistema).toBe("0.4.0");
  });

  it("la orden de instalar sí es estricta, y solo con un número de versión", () => {
    expect(InstalarActualizacionEntradaSchema.safeParse({ version: "0.4.0" }).success).toBe(true);
    expect(InstalarActualizacionEntradaSchema.safeParse({ version: "v0.4.0" }).success).toBe(false);
    expect(InstalarActualizacionEntradaSchema.safeParse({ version: "0.4.0", sinFirma: true }).success).toBe(false);
  });
});
