import { z } from "zod";
import { AlquilerSchema, HoraAdicionalSchema } from "./alquileres.js";
import { AccionAuditoriaSchema, RegistroAuditoriaSchema, TipoEntidadAuditadaSchema } from "./auditoria.js";
import { MovimientoCajaSchema, DetalleCierreSchema, TurnoSchema } from "./caja.js";
import { ClienteSchema, PrecioEspecialClienteSchema } from "./clientes.js";
import {
  CentimosConSignoSchema,
  CentimosSchema,
  FechaISOSchema,
  IdSchema,
  MilesimasSchema,
  TextoRequeridoSchema,
} from "./comun.js";
import { TrabajoImpresionSchema } from "./comprobantes.js";
import { ConfiguracionGlobalSchema } from "./configuracion.js";
import { CodigoErrorNegocioSchema } from "./errores.js";
import {
  EstadoTemporalAlquilerSchema,
  EstadoTicketSchema,
  TipoTicketSchema,
  MotivoSalidaSchema,
  OperacionAutorizableSchema,
  OrigenPrecioAlquilerSchema,
  OrigenTicketSchema,
  TipoHoraAdicionalSchema,
  TipoMovimientoCajaSchema,
  UnidadMedidaSchema,
} from "./estados.js";
import { HabitacionSchema } from "./habitaciones.js";
import { sonUnicos } from "./interno.js";
import { PermisoSchema } from "./permisos.js";
import { MovimientoInventarioSchema, ProductoSchema } from "./tienda.js";
import { AjustePuntualSchema, LineaTicketSchema, MetodoPagoSchema, TicketSchema } from "./tickets.js";
import { RangoSchema, UsuarioSchema } from "./usuarios.js";

// Cuerpos de entrada y salida de la API local (Planos §11). El servidor valida con estos esquemas
// y los clientes los usan para sus tipos: ninguno define su propia versión (Planos §16.1).
// Las reglas de negocio (motivo obligatorio, ajuste al alza, etc.) las aplica el dominio y responden
// con `codigo`; aquí solo se valida la forma.

export const RUTAS = {
  login: "/auth/login",
  abrirTurno: "/turnos",
  turnoActual: "/turnos/actual",
  cerrarTurno: "/turnos/actual/cierre",
  turnosAbiertos: "/turnos/abiertos",
  forzarCierreTurno: "/turnos/:id/cierre-forzado",
  /** Detalle del cierre de un turno propio ya cerrado (decisión 46). */
  detalleCierre: "/turnos/:id/detalle-cierre",
  tablero: "/tablero",
  cotizarIngreso: "/alquileres/cotizacion",
  registrarIngreso: "/alquileres",
  cotizarHoraAdicional: "/alquileres/:id/hora-adicional/cotizacion",
  registrarHoraAdicional: "/alquileres/:id/horas-adicionales",
  registrarSalida: "/alquileres/:id/salida",
  registrarSalidaSinPago: "/alquileres/:id/salida-sin-pago",
  /** Ingreso que se cobra después (decisión 44): ocupa la habitación y deja una deuda en vez de un ticket. */
  registrarIngresoSinCobrar: "/alquileres/sin-cobrar",
  /** Deudas pendientes (decisión 44): de habitaciones ocupadas y de clientes que ya salieron. */
  deudas: "/deudas",
  cobrarDeuda: "/deudas/:id/cobro",
  anularDeuda: "/deudas/:id/anulacion",
  /** Historial de alquileres con su cliente (decisión 32): solo con `client_pricing.manage`, nunca el cajero. */
  historialAlquileres: "/alquileres/historial",
  /** Habitación, cliente y tienda en una sola lista, con los anulados (decisión 48). Mismo permiso. */
  historial: "/historial",
  /** Quién ocupa la habitación, solo mientras el alquiler está abierto (decisión 32). */
  clienteDeAlquiler: "/alquileres/:id/cliente",
  /** Todo un alquiler: estancia, horas adicionales y cobros completos (decisión 34). Mismo permiso que el historial. */
  detalleAlquiler: "/alquileres/:id/detalle",
  categoriasProducto: "/categorias-producto",
  categoriaProducto: "/categorias-producto/:id",
  productos: "/productos",
  producto: "/productos/:id",
  reponerProducto: "/productos/:id/reposicion",
  salidaStock: "/productos/:id/salida",
  conteoStock: "/productos/:id/conteo",
  movimientosInventario: "/movimientos-inventario",
  registrarVenta: "/ventas",
  generarCodigoAutorizacion: "/codigos-autorizacion",
  anularTicket: "/tickets/:id/anulacion",
  reimprimirTicket: "/tickets/:id/reimpresion",
  tickets: "/tickets",
  reporteVentas: "/reportes/ventas",
  reporteArqueos: "/reportes/arqueos",
  reporteOcupacion: "/reportes/ocupacion",
  /** Los turnos de un periodo y el registro completo de uno (decisión 47). */
  reporteTurnos: "/reportes/turnos",
  registroTurno: "/reportes/turnos/:id",
  /** Cuándo se vende más (decisión 49). */
  estadisticas: "/reportes/estadisticas",
  reporteClientesYTienda: "/reportes/clientes-y-tienda",
  // Limpieza (CU-15 a CU-17): lo que consume apps/cleaning.
  habitacionesPendientesLimpieza: "/habitaciones/pendientes-limpieza",
  marcarHabitacionLista: "/habitaciones/:id/lista",
  /** Devuelve a limpieza una habitación libre (decisión 45). */
  marcarHabitacionSucia: "/habitaciones/:id/sucia",
  reportarMantenimiento: "/habitaciones/:id/reporte-mantenimiento",
  // Administración de habitaciones (CU-13, CU-14).
  habitaciones: "/habitaciones",
  habitacion: "/habitaciones/:id",
  bloquearHabitacion: "/habitaciones/:id/bloqueo",
  reactivarHabitacion: "/habitaciones/:id/reactivacion",
  // Clientes y precios especiales (CU-08, CU-09).
  clientes: "/clientes",
  cliente: "/clientes/:id",
  /** Vetar o quitar el veto a un cliente (decisión 35). */
  vetoCliente: "/clientes/:id/veto",
  preciosEspecialesCliente: "/clientes/:id/precios-especiales",
  precioEspecialCliente: "/clientes/:id/precios-especiales/:habitacionId",
  // Usuarios (CU-23).
  usuarios: "/usuarios",
  usuario: "/usuarios/:id",
  contrasenaUsuario: "/usuarios/:id/contrasena",
  rangos: "/rangos",
  rango: "/rangos/:id",
  // Movimientos manuales de caja (CU-18).
  movimientosCaja: "/turnos/actual/movimientos",
  // Configuración (CU-27) y métodos de pago (RF-54).
  configuracion: "/configuracion",
  metodosPago: "/metodos-pago",
  metodoPago: "/metodos-pago/:id",
  auditoria: "/auditoria",
  // Espejo en la nube (ADR-06): estado y "sincronizar ahora" desde el Dashboard.
  estadoEspejo: "/espejo",
  sincronizarEspejo: "/espejo/sincronizacion",
  // Respaldos de la base (Planos §14.3): estado y "copiar ahora" desde el Dashboard.
  estadoRespaldos: "/respaldos",
  respaldar: "/respaldos/copia",
  // Aviso de versiones nuevas (decisión 30).
  estadoActualizacion: "/actualizacion",
  instalarActualizacion: "/actualizacion/instalacion",
  // Impresora de comprobantes (RF-56): estado para el aviso del POS y "reintentar ahora"; el logotipo, para la
  // vista previa de la Configuración.
  estadoImpresora: "/impresora/estado",
  reintentarImpresion: "/impresora/reintento",
  logoComprobante: "/impresora/logo",
  salud: "/health",
} as const;

/** Cabecera obligatoria en toda operación que cobra (RF-59): reintentar con la misma clave no cobra dos veces. */
export const CABECERA_IDEMPOTENCIA = "idempotency-key";
export const ClaveIdempotenciaSchema = z.string().trim().min(8).max(128);

/** Errores técnicos de la API; los de negocio usan `CodigoErrorNegocio`. */
export const CodigoErrorApiSchema = z.enum([
  "VALIDACION",
  "NO_AUTENTICADO",
  "PERMISO_DENEGADO",
  "NO_ENCONTRADO",
  "CLAVE_IDEMPOTENCIA_REUTILIZADA",
  /** Faltan las variables de entorno del espejo en la nube. */
  "ESPEJO_NO_CONFIGURADO",
  /** Ya hay una sincronización con el espejo en marcha. */
  "SINCRONIZACION_EN_CURSO",
  /** Falta configurar ese respaldo (la copia externa necesita carpeta y clave pública). */
  "RESPALDO_NO_CONFIGURADO",
  /** Ya hay una copia en marcha. */
  "RESPALDO_EN_CURSO",
  "ERROR_INTERNO",
]);
export type CodigoErrorApi = z.infer<typeof CodigoErrorApiSchema>;

export const RespuestaErrorSchema = z
  .object({
    codigo: z.union([CodigoErrorNegocioSchema, CodigoErrorApiSchema]),
    mensaje: z.string(),
  })
  .strict();
export type RespuestaError = z.infer<typeof RespuestaErrorSchema>;

// --- Autenticación ---

export const LoginEntradaSchema = z
  .object({ nombreUsuario: TextoRequeridoSchema, contrasena: z.string().min(1) })
  .strict();
export type LoginEntrada = z.infer<typeof LoginEntradaSchema>;

export const LoginRespuestaSchema = z
  .object({ token: z.string().min(1), usuario: UsuarioSchema, permisos: z.array(PermisoSchema) })
  .strict();
export type LoginRespuesta = z.infer<typeof LoginRespuestaSchema>;

// --- Cobros ---

/** Un pago recibido. `montoRecibido` solo para efectivo con vuelto (RF-04). */
export const PagoEntradaSchema = z
  .object({
    metodoPagoId: IdSchema,
    monto: CentimosSchema,
    montoRecibido: CentimosSchema.nullable(),
    referencia: z.string().nullable(),
  })
  .strict();
export type PagoEntrada = z.infer<typeof PagoEntradaSchema>;

/** Ajuste puntual pedido por el cajero (RN-17, RN-18). `motivo` lo valida el dominio (REASON_REQUIRED). */
export const AjusteEntradaSchema = z.object({ montoAjustado: CentimosSchema, motivo: z.string() }).strict();
export type AjusteEntrada = z.infer<typeof AjusteEntradaSchema>;

/** Cotización devuelta antes de cobrar: el total que el POS muestra al cajero. */
export const CotizacionSchema = z
  .object({
    lineas: z.array(LineaTicketSchema.innerType().omit({ id: true })),
    total: CentimosSchema,
    ajustePuntual: AjustePuntualSchema.nullable(),
  })
  .strict();
export type CotizacionApi = z.infer<typeof CotizacionSchema>;

// --- Turnos ---

export const AbrirTurnoEntradaSchema = z.object({ efectivoInicial: CentimosSchema }).strict();
export type AbrirTurnoEntrada = z.infer<typeof AbrirTurnoEntradaSchema>;

/**
 * Intentos de cierre rechazados por diferencia sin comentario que se permiten sin código. Desde el siguiente, cada
 * intento exige un código de autorización `REINTENTAR_CIERRE_TURNO` (decisión 25): el aviso de "no coincide" no
 * debe servir para adivinar el esperado probando montos.
 */
export const MAX_CIERRES_RECHAZADOS_SIN_CODIGO = 3;

/**
 * Arqueo ciego (RN-34): el cajero envía lo contado; el esperado solo se revela en la respuesta. Tras
 * `MAX_CIERRES_RECHAZADOS_SIN_CODIGO` rechazos, `codigoAutorizacion` es obligatorio (decisión 25).
 */
export const CerrarTurnoEntradaSchema = z
  .object({
    efectivoContado: CentimosSchema,
    comentario: z.string().nullable(),
    codigoAutorizacion: z.string().nullable().optional(),
  })
  .strict();
export type CerrarTurnoEntrada = z.infer<typeof CerrarTurnoEntradaSchema>;

export const TurnoRespuestaSchema = TurnoSchema;

/** Detalle del cierre: solo de un turno propio y ya cerrado, para no revelar el esperado antes (decisión 46). */
export const DetalleCierreRespuestaSchema = DetalleCierreSchema;

/** Turno abierto de quien consulta, o null si no tiene: el POS lo pide al iniciar (RN-32). */
export const TurnoActualRespuestaSchema = z.object({ turno: TurnoSchema.nullable() }).strict();
export type TurnoActualRespuesta = z.infer<typeof TurnoActualRespuestaSchema>;

/**
 * Cierre forzado de un turno ajeno (CU-20, RF-43), p. ej. un turno abandonado. El conteo es opcional: si
 * el Administrador cuenta el cajón, queda registrada la diferencia; si no, solo el esperado.
 */
export const ForzarCierreTurnoEntradaSchema = z
  .object({ efectivoContado: CentimosSchema.nullable(), comentario: z.string().nullable() })
  .strict();
export type ForzarCierreTurnoEntrada = z.infer<typeof ForzarCierreTurnoEntradaSchema>;

/**
 * Ingreso o retiro manual de efectivo en el turno propio (RF-42). Lleva `idempotency-key`: un reintento
 * no debe duplicar un retiro, porque desvirtuaría el arqueo. El motivo lo valida el dominio (REASON_REQUIRED).
 */
export const MovimientoCajaEntradaSchema = z
  .object({ tipo: TipoMovimientoCajaSchema, monto: CentimosSchema.positive(), motivo: z.string() })
  .strict();
export type MovimientoCajaEntrada = z.infer<typeof MovimientoCajaEntradaSchema>;

export const MovimientoCajaRespuestaSchema = MovimientoCajaSchema;

// --- Alquileres ---

export const CotizarIngresoEntradaSchema = z
  .object({
    habitacionId: IdSchema,
    clienteId: IdSchema.nullable(),
    horasAdicionalesAlIngreso: z.number().int().nonnegative(),
  })
  .strict();
export type CotizarIngresoEntrada = z.infer<typeof CotizarIngresoEntradaSchema>;

export const CotizacionIngresoRespuestaSchema = CotizacionSchema.extend({
  origenPrecio: OrigenPrecioAlquilerSchema,
  salidaProgramadaEn: FechaISOSchema,
}).strict();
export type CotizacionIngresoRespuesta = z.infer<typeof CotizacionIngresoRespuestaSchema>;

/**
 * Productos que el huésped compra al ingresar (decisión 37): se cobran con la habitación, a precio de huésped, en
 * un ticket de venta aparte. `confirmarSinStock`, como en la tienda (decisión 29).
 */
export const ProductosIngresoEntradaSchema = z
  .object({
    items: z.array(z.object({ productoId: IdSchema, cantidadMilesimas: MilesimasSchema.positive() }).strict()).min(1),
    confirmarSinStock: z.boolean().default(false),
  })
  .strict();
export type ProductosIngresoEntrada = z.infer<typeof ProductosIngresoEntradaSchema>;

/**
 * Ingreso cobrado. Con `productos` (decisión 37), `pagos` cubre la habitación más los productos: el servidor los
 * reparte entre los dos tickets, y el ajuste solo cambia el precio de la habitación.
 */
export const RegistrarIngresoEntradaSchema = CotizarIngresoEntradaSchema.extend({
  ajuste: AjusteEntradaSchema.nullable(),
  pagos: z.array(PagoEntradaSchema).min(1),
  /** Obligatorio si el cliente está vetado: código `INGRESO_CLIENTE_VETADO` de un Administrador (decisión 35). */
  codigoAutorizacion: z.string().nullable().optional(),
  productos: ProductosIngresoEntradaSchema.nullable().optional(),
}).strict();
export type RegistrarIngresoEntrada = z.infer<typeof RegistrarIngresoEntradaSchema>;

export const RegistrarIngresoRespuestaSchema = z
  .object({
    alquiler: AlquilerSchema,
    habitacion: HabitacionSchema,
    ticket: TicketSchema,
    /** El ticket de venta de los productos (decisión 37); null si el ingreso no trajo productos. */
    venta: TicketSchema.nullable().default(null),
  })
  .strict();
export type RegistrarIngresoRespuesta = z.infer<typeof RegistrarIngresoRespuestaSchema>;

/**
 * Ingreso que se cobra después (decisión 44), p. ej. cuando paga la pareja que llega luego. Los productos se venden
 * aparte, porque esos se pagan en el momento; un cliente vetado no puede usarlo.
 */
export const RegistrarIngresoSinCobrarEntradaSchema = CotizarIngresoEntradaSchema.extend({
  ajuste: AjusteEntradaSchema.nullable(),
}).strict();
export type RegistrarIngresoSinCobrarEntrada = z.infer<typeof RegistrarIngresoSinCobrarEntradaSchema>;

/** Lo que se debe por una habitación entregada sin cobrar (decisión 44). Solo se listan las pendientes. */
export const DeudaSchema = z
  .object({
    id: IdSchema,
    alquilerId: IdSchema,
    habitacionNumero: TextoRequeridoSchema,
    cliente: ClienteSchema,
    monto: CentimosSchema,
    registradaEn: FechaISOSchema,
    /** Quién dejó entrar sin cobrar. */
    registradaPorNombre: TextoRequeridoSchema,
    /** false: el cliente ya salió sin pagar. */
    alquilerAbierto: z.boolean(),
    motivoSalida: TextoRequeridoSchema.nullable(),
  })
  .strict();
export type Deuda = z.infer<typeof DeudaSchema>;

export const RegistrarIngresoSinCobrarRespuestaSchema = z
  .object({ alquiler: AlquilerSchema, habitacion: HabitacionSchema, deuda: DeudaSchema })
  .strict();
export type RegistrarIngresoSinCobrarRespuesta = z.infer<typeof RegistrarIngresoSinCobrarRespuestaSchema>;

/** Cobro de una deuda, siempre completa. El ticket sale en el turno de quien cobra. */
export const CobrarDeudaEntradaSchema = z.object({ pagos: z.array(PagoEntradaSchema).min(1) }).strict();
export type CobrarDeudaEntrada = z.infer<typeof CobrarDeudaEntradaSchema>;

export const AnularDeudaEntradaSchema = z.object({ motivo: z.string() }).strict();
export type AnularDeudaEntrada = z.infer<typeof AnularDeudaEntradaSchema>;

/** Cotización de la hora adicional: el tipo lo decide el sistema (RF-08). */
export const CotizacionHoraAdicionalRespuestaSchema = z
  .object({
    tipo: TipoHoraAdicionalSchema,
    estadoTemporal: EstadoTemporalAlquilerSchema,
    salidaAnterior: FechaISOSchema,
    salidaNueva: FechaISOSchema,
    cotizacion: CotizacionSchema,
  })
  .strict();
export type CotizacionHoraAdicionalRespuesta = z.infer<typeof CotizacionHoraAdicionalRespuestaSchema>;

/** Horas que se cobran de una vez en una habitación ocupada (decisión 39). */
export const HorasAdicionalesSchema = z.number().int().min(1).max(24);

/** `?horas=3` en la cotización de la hora adicional; sin ella, una hora. */
export const CotizarHoraAdicionalConsultaSchema = z
  .object({ horas: z.coerce.number().pipe(HorasAdicionalesSchema).default(1) })
  .strict();
export type CotizarHoraAdicionalConsulta = z.infer<typeof CotizarHoraAdicionalConsultaSchema>;

export const RegistrarHoraAdicionalEntradaSchema = z
  .object({
    ajuste: AjusteEntradaSchema.nullable(),
    pagos: z.array(PagoEntradaSchema).min(1),
    /** Sin ella, una hora: así siguen funcionando los POS anteriores. */
    horas: HorasAdicionalesSchema.default(1),
  })
  .strict();
export type RegistrarHoraAdicionalEntrada = z.infer<typeof RegistrarHoraAdicionalEntradaSchema>;

export const RegistrarHoraAdicionalRespuestaSchema = z
  .object({ alquiler: AlquilerSchema, horaAdicional: HoraAdicionalSchema, ticket: TicketSchema })
  .strict();
export type RegistrarHoraAdicionalRespuesta = z.infer<typeof RegistrarHoraAdicionalRespuestaSchema>;

/**
 * Tablero del POS (Planos §11.2 `/rooms/board`): cada habitación con su alquiler abierto, si lo tiene. El
 * estado temporal lo calcula el servidor con su hora (`ahora`, RF-07, RN-11); el POS usa `ahora` para
 * corregir su reloj entre una consulta y la siguiente. `tickets` son los del alquiler, para anular (CU-21).
 */
export const AlquilerEnTableroSchema = z
  .object({ alquiler: AlquilerSchema, estadoTemporal: EstadoTemporalAlquilerSchema, tickets: z.array(TicketSchema) })
  .strict();
export type AlquilerEnTablero = z.infer<typeof AlquilerEnTableroSchema>;

export const TableroSchema = z
  .object({
    ahora: FechaISOSchema,
    habitaciones: z.array(
      z.object({ habitacion: HabitacionSchema, alquiler: AlquilerEnTableroSchema.nullable() }).strict(),
    ),
  })
  .strict();
export type Tablero = z.infer<typeof TableroSchema>;

/**
 * Cliente de un alquiler abierto (decisión 32), para que el cajero sepa quién ocupa la habitación. null si ingresó
 * sin identificarse. Ruta aparte del tablero para no romper a los POS anteriores, que rechazan campos nuevos.
 */
export const ClienteDeAlquilerRespuestaSchema = z.object({ cliente: ClienteSchema.nullable() }).strict();
export type ClienteDeAlquilerRespuesta = z.infer<typeof ClienteDeAlquilerRespuestaSchema>;

/** Cuántos alquileres devuelve el historial: los más recientes que cumplen el filtro. */
export const LIMITE_HISTORIAL_ALQUILERES = 200;

/**
 * Filtro del historial de alquileres (decisión 32). Periodo [desde, hasta) en UTC sobre la hora de ingreso; el
 * Dashboard lo arma con días de Lima. Sin filtros: los últimos `LIMITE_HISTORIAL_ALQUILERES`.
 */
export const HistorialAlquileresConsultaSchema = z
  .object({
    desde: FechaISOSchema.optional(),
    hasta: FechaISOSchema.optional(),
    habitacionId: IdSchema.optional(),
    clienteId: IdSchema.optional(),
  })
  .strict();
export type HistorialAlquileresConsulta = z.infer<typeof HistorialAlquileresConsultaSchema>;

/** Una fila del historial: el alquiler, su habitación, su cliente (si se identificó), sus cobros y quién lo registró. */
export const FilaHistorialAlquilerSchema = z
  .object({
    alquiler: AlquilerSchema,
    habitacionNumero: TextoRequeridoSchema,
    cliente: ClienteSchema.nullable(),
    tickets: z.array(
      z
        .object({ numero: z.number().int().positive(), tipo: TipoTicketSchema, estado: EstadoTicketSchema, total: CentimosConSignoSchema })
        .strict(),
    ),
    registradoPorNombre: TextoRequeridoSchema,
  })
  .strict();
export type FilaHistorialAlquiler = z.infer<typeof FilaHistorialAlquilerSchema>;

/** Filtro del historial (decisión 48). Periodo [desde, hasta) en UTC; el Dashboard lo arma con días de Lima. */
export const HistorialConsultaSchema = z
  .object({ desde: FechaISOSchema, hasta: FechaISOSchema, habitacionId: IdSchema.optional(), clienteId: IdSchema.optional() })
  .strict()
  .refine((p) => p.desde < p.hasta, { path: ["hasta"], message: "El periodo debe terminar después de empezar." });
export type HistorialConsulta = z.infer<typeof HistorialConsultaSchema>;

/** Qué se cobró en un ticket, contado para leer: horas adicionales y productos, sin precios unitarios. */
export const CobroHistorialSchema = z
  .object({
    ticketId: IdSchema,
    origen: OrigenTicketSchema,
    horas: z.number().int().nonnegative(),
    productos: z.array(z.object({ descripcion: TextoRequeridoSchema, cantidad: MilesimasSchema.positive() }).strict()),
    monto: CentimosSchema,
    metodosPago: z.array(TextoRequeridoSchema),
  })
  .strict();
export type CobroHistorial = z.infer<typeof CobroHistorialSchema>;

/** Un alquiler con todo lo que pagó, o una venta de tienda que no es de ningún alquiler (`alquiler` null). */
export const FilaHistorialSchema = z
  .object({
    /** Ingreso del alquiler, o momento de la venta. */
    cuando: FechaISOSchema,
    alquiler: z
      .object({
        id: IdSchema,
        cerradoEn: FechaISOSchema.nullable(),
        salidaSinPago: z.boolean(),
        /** Deuda pendiente de la habitación (decisión 44); 0 si no debe. */
        debe: CentimosSchema,
      })
      .strict()
      .nullable(),
    habitacionNumero: TextoRequeridoSchema.nullable(),
    cliente: z.object({ id: IdSchema, nombre: TextoRequeridoSchema }).strict().nullable(),
    cajeroNombre: TextoRequeridoSchema,
    /** Solo cobros vigentes. */
    cobros: z.array(CobroHistorialSchema),
    totalHabitacion: CentimosSchema,
    totalTienda: CentimosSchema,
  })
  .strict();
export type FilaHistorial = z.infer<typeof FilaHistorialSchema>;

/** Un cobro anulado en el periodo. `autorizadoPorNombre`: quién generó el código; null si anuló con su propio permiso. */
export const AnuladoHistorialSchema = z
  .object({
    cobro: CobroHistorialSchema,
    cobradoEn: FechaISOSchema,
    anuladoEn: FechaISOSchema,
    habitacionNumero: TextoRequeridoSchema.nullable(),
    clienteNombre: TextoRequeridoSchema.nullable(),
    motivo: z.string(),
    anuladoPorNombre: TextoRequeridoSchema,
    autorizadoPorNombre: TextoRequeridoSchema.nullable(),
  })
  .strict();
export type AnuladoHistorial = z.infer<typeof AnuladoHistorialSchema>;

export const HistorialSchema = z
  .object({
    /** De lo más nuevo a lo más antiguo. */
    filas: z.array(FilaHistorialSchema),
    resumen: z
      .object({
        habitaciones: CentimosSchema,
        tienda: CentimosSchema,
        ventasTienda: z.number().int().nonnegative(),
        alquileres: z.number().int().nonnegative(),
        clientes: z.number().int().nonnegative(),
        /** El cliente que vino más veces; null si nadie repitió o hay empate. */
        masFrecuente: z.object({ nombre: TextoRequeridoSchema, veces: z.number().int().positive() }).strict().nullable(),
      })
      .strict(),
    anulados: z.array(AnuladoHistorialSchema),
    resumenAnulados: z
      .object({
        cantidad: z.number().int().nonnegative(),
        monto: CentimosSchema,
        porTrabajador: z.array(
          z.object({ nombre: TextoRequeridoSchema, cantidad: z.number().int().positive(), monto: CentimosSchema }).strict(),
        ),
      })
      .strict(),
  })
  .strict();
export type Historial = z.infer<typeof HistorialSchema>;

/**
 * Detalle de un alquiler (decisión 34): lo de su fila del historial, más las horas adicionales y los tickets completos,
 * con líneas, pagos, ajuste y anulación. Trae los nombres de los usuarios y de los métodos de pago que aparecen, porque
 * quien lo consulta puede no tener acceso a usuarios ni a la configuración.
 */
export const DetalleAlquilerSchema = z
  .object({
    alquiler: AlquilerSchema,
    habitacionNumero: TextoRequeridoSchema,
    cliente: ClienteSchema.nullable(),
    registradoPorNombre: TextoRequeridoSchema,
    horasAdicionales: z.array(HoraAdicionalSchema),
    /** Del más antiguo al más nuevo; incluye los compensatorios de las anulaciones. */
    tickets: z.array(TicketSchema),
    nombresUsuario: z.record(IdSchema, TextoRequeridoSchema),
    nombresMetodoPago: z.record(IdSchema, TextoRequeridoSchema),
  })
  .strict();
export type DetalleAlquiler = z.infer<typeof DetalleAlquilerSchema>;

/** `motivoDeuda` (decisión 44): obligatorio si la habitación sigue sin pagar. */
export const SalidaEntradaSchema = z.object({ motivoDeuda: z.string().nullable().optional() }).strict();
export type SalidaEntrada = z.infer<typeof SalidaEntradaSchema>;

export const SalidaSinPagoEntradaSchema = z.object({ motivo: z.string() }).strict();
export type SalidaSinPagoEntrada = z.infer<typeof SalidaSinPagoEntradaSchema>;

export const SalidaRespuestaSchema = z.object({ alquiler: AlquilerSchema, habitacion: HabitacionSchema }).strict();
export type SalidaRespuesta = z.infer<typeof SalidaRespuestaSchema>;

// --- Tienda ---

export const CategoriaProductoEntradaSchema = z.object({ nombre: TextoRequeridoSchema }).strict();
export type CategoriaProductoEntrada = z.infer<typeof CategoriaProductoEntradaSchema>;

/** `moverA`: categoría que recibe los productos de la que se elimina (decisión 28). */
export const EliminarCategoriaConsultaSchema = z.object({ moverA: IdSchema.optional() }).strict();
export type EliminarCategoriaConsulta = z.infer<typeof EliminarCategoriaConsultaSchema>;

/** Categoría que recibe los productos dados de alta sin categoría (decisión 33). El servidor la crea si falta. */
export const NOMBRE_SIN_CATEGORIA = "Sin categoría";

/**
 * Alta o edición de un producto (RF-53, decisión 31). La unidad solo se puede cambiar mientras el producto no tenga
 * movimientos ni ventas. `categoriaId` null: el producto va a la categoría `NOMBRE_SIN_CATEGORIA` (decisión 33).
 * `stockContado` (decisión 38): lo que se contó, guardado como conteo en el kardex; null deja el stock como está. Al
 * editar, `stockVisto` es el stock que mostraba la pantalla: si cambió, se rechaza para no pisar una venta.
 */
export const ProductoEntradaSchema = z
  .object({
    categoriaId: IdSchema.nullable(),
    nombre: TextoRequeridoSchema,
    sku: TextoRequeridoSchema.max(40).nullable(),
    codigoBarras: TextoRequeridoSchema.nullable(),
    unidad: UnidadMedidaSchema,
    precioHuesped: CentimosSchema,
    precioPublico: CentimosSchema,
    costo: CentimosSchema.nullable(),
    controlaStock: z.boolean(),
    stockMinimo: MilesimasSchema.nonnegative().nullable(),
    stockOptimo: MilesimasSchema.nonnegative().nullable(),
    activo: z.boolean(),
    stockContado: MilesimasSchema.nonnegative().nullable().default(null),
    stockVisto: MilesimasSchema.nullable().default(null),
  })
  .strict()
  .refine((p) => p.stockMinimo === null || p.stockOptimo === null || p.stockOptimo >= p.stockMinimo, {
    path: ["stockOptimo"],
    message: "El stock óptimo no puede ser menor que el mínimo.",
  });
export type ProductoEntrada = z.infer<typeof ProductoEntradaSchema>;

/**
 * Filtro del catálogo: `codigoBarras` es lo que lee el scanner USB. Sin `incluirInactivos`, solo los activos (lo que
 * se vende). `incluirInactivos=true` es para la gestión del catálogo en el Dashboard y exige `inventory.manage`:
 * sin él, un producto desactivado no se podría volver a activar.
 */
export const ProductosConsultaSchema = z
  .object({
    codigoBarras: TextoRequeridoSchema.optional(),
    incluirInactivos: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
  })
  .strict();
export type ProductosConsulta = z.infer<typeof ProductosConsultaSchema>;

/** Ingreso de mercadería (RN-25, RF-35). Cantidades en milésimas de la unidad del producto (decisión 31). */
export const ReposicionEntradaSchema = z.object({ cantidad: MilesimasSchema.positive() }).strict();
export type ReposicionEntrada = z.infer<typeof ReposicionEntradaSchema>;

export const ReposicionRespuestaSchema = z
  .object({ producto: ProductoSchema, movimiento: MovimientoInventarioSchema })
  .strict();
export type ReposicionRespuesta = z.infer<typeof ReposicionRespuestaSchema>;

/**
 * Salida y conteo (decisión 29). `stockVisto` es el stock que tenía la pantalla: si cambió, se rechaza, para no
 * repetir una salida con un doble clic ni pisar una venta hecha mientras se contaba. El detalle de una salida por
 * OTRO motivo lo exige el dominio. Cantidades en milésimas (decisión 31).
 */
export const SalidaStockEntradaSchema = z
  .object({
    cantidad: MilesimasSchema.positive(),
    motivoSalida: MotivoSalidaSchema,
    motivo: z.string().nullable(),
    stockVisto: MilesimasSchema,
  })
  .strict();
export type SalidaStockEntrada = z.infer<typeof SalidaStockEntradaSchema>;

export const ConteoStockEntradaSchema = z
  .object({ contado: MilesimasSchema.nonnegative(), nota: z.string().nullable(), stockVisto: MilesimasSchema })
  .strict();
export type ConteoStockEntrada = z.infer<typeof ConteoStockEntradaSchema>;

export const MovimientoStockRespuestaSchema = ReposicionRespuestaSchema;

/** Cuántos movimientos devuelve el historial: los más recientes, de un producto o de todos. */
export const LIMITE_MOVIMIENTOS_INVENTARIO = 200;

export const MovimientosInventarioConsultaSchema = z.object({ productoId: IdSchema.optional() }).strict();
export type MovimientosInventarioConsulta = z.infer<typeof MovimientosInventarioConsultaSchema>;

/** Una fila del historial. `saldo` es el stock del producto justo después de ese movimiento. */
export const MovimientoHistorialSchema = z
  .object({
    movimiento: MovimientoInventarioSchema,
    productoNombre: TextoRequeridoSchema,
    unidad: UnidadMedidaSchema,
    creadoPorNombre: TextoRequeridoSchema,
    ticketNumero: z.number().int().positive().nullable(),
    saldo: MilesimasSchema,
  })
  .strict();
export type MovimientoHistorial = z.infer<typeof MovimientoHistorialSchema>;

/**
 * `cantidadMilesimas` y no `cantidad` (decisión 31): un POS anterior, que envía unidades enteras en `cantidad`, es
 * rechazado por el contrato en vez de vender 0,002 de cada producto.
 */
export const ItemVentaEntradaSchema = z
  .object({ productoId: IdSchema, cantidadMilesimas: MilesimasSchema.positive() })
  .strict();

/**
 * Venta de tienda. `esHuesped` lo indica el cajero de forma explícita (RN-22): la tienda no infiere
 * alquileres (RES-02). Asociar una habitación es opcional (RN-24) y solo tiene sentido si es huésped.
 * `confirmarSinStock`: el cajero vio el aviso y confirma vender más de lo que hay (decisión 29).
 */
export const RegistrarVentaEntradaSchema = z
  .object({
    items: z.array(ItemVentaEntradaSchema).min(1),
    esHuesped: z.boolean(),
    habitacionReferenciaId: IdSchema.nullable(),
    ajuste: AjusteEntradaSchema.nullable(),
    pagos: z.array(PagoEntradaSchema).min(1),
    confirmarSinStock: z.boolean().default(false),
  })
  .strict()
  .refine((v) => v.habitacionReferenciaId === null || v.esHuesped, {
    path: ["habitacionReferenciaId"],
    message: "Solo una venta a huésped se asocia a una habitación.",
  });
export type RegistrarVentaEntrada = z.infer<typeof RegistrarVentaEntradaSchema>;

export const RegistrarVentaRespuestaSchema = TicketSchema;

// --- Anulación (CU-21, RN-36, RN-46) ---

/**
 * Código de autorización recién generado. Es la única vez que se muestra en claro: el servidor solo
 * guarda su hash y no lo vuelve a listar.
 */
export const GenerarCodigoAutorizacionRespuestaSchema = z
  .object({ id: IdSchema, codigo: TextoRequeridoSchema, operacion: OperacionAutorizableSchema, expiraEn: FechaISOSchema })
  .strict();

/** Para qué operación se genera el código. Sin cuerpo, para anular un cobro (como siempre). */
export const GenerarCodigoAutorizacionEntradaSchema = z
  .object({ operacion: OperacionAutorizableSchema.default("ANULAR_TICKET") })
  .strict();
export type GenerarCodigoAutorizacionEntrada = z.infer<typeof GenerarCodigoAutorizacionEntradaSchema>;
export type GenerarCodigoAutorizacionRespuesta = z.infer<typeof GenerarCodigoAutorizacionRespuestaSchema>;

/** `codigoAutorizacion` es obligatorio para quien no tiene `tickets.void` (RN-46). */
export const AnularTicketEntradaSchema = z
  .object({ motivo: z.string(), codigoAutorizacion: z.string().nullable() })
  .strict();
export type AnularTicketEntrada = z.infer<typeof AnularTicketEntradaSchema>;

export const AnularTicketRespuestaSchema = z
  .object({ original: TicketSchema, compensatorio: TicketSchema })
  .strict();
export type AnularTicketRespuesta = z.infer<typeof AnularTicketRespuestaSchema>;

// --- Reportes (§25, RF-47, RF-48) ---

/** Periodo [desde, hasta) en UTC. */
export const PeriodoConsultaSchema = z
  .object({ desde: FechaISOSchema, hasta: FechaISOSchema })
  .strict()
  .refine((p) => Date.parse(p.desde) < Date.parse(p.hasta), {
    path: ["hasta"],
    message: "hasta debe ser posterior a desde.",
  });
export type PeriodoConsulta = z.infer<typeof PeriodoConsultaSchema>;

/**
 * Ventas del periodo (RF-47). Solo cuentan los tickets vigentes: cobros no anulados. Todos los desgloses
 * suman el total, salvo `porProducto`, que solo cubre las líneas de producto.
 */
export const ReporteVentasSchema = z
  .object({
    total: CentimosSchema,
    cantidadTickets: z.number().int().nonnegative(),
    porOrigen: z.array(z.object({ origen: OrigenTicketSchema, total: CentimosSchema }).strict()),
    porMetodoPago: z.array(z.object({ metodoPagoId: IdSchema, total: CentimosSchema }).strict()),
    /** Día calendario en la hora de Lima, "AAAA-MM-DD". */
    porDia: z.array(z.object({ dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), total: CentimosSchema }).strict()),
    porTurno: z.array(z.object({ turnoId: IdSchema, total: CentimosSchema }).strict()),
    porProducto: z.array(
      z
        .object({
          productoId: IdSchema,
          descripcion: z.string(),
          /** En milésimas (decisión 31). */
          cantidad: MilesimasSchema.nonnegative(),
          total: CentimosSchema,
        })
        .strict(),
    ),
  })
  .strict();
export type ReporteVentas = z.infer<typeof ReporteVentasSchema>;

/** Arqueos de los turnos cerrados en el periodo (§25). */
export const ReporteArqueosSchema = z
  .object({
    turnos: z.array(TurnoSchema),
    diferenciaTotal: CentimosConSignoSchema,
    turnosConDiferencia: z.number().int().nonnegative(),
  })
  .strict();
export type ReporteArqueos = z.infer<typeof ReporteArqueosSchema>;

/** Un turno con lo que se hizo en él (decisión 47). */
export const FilaTurnoSchema = z
  .object({
    turno: TurnoSchema,
    cajeroNombre: TextoRequeridoSchema,
    cerradoPorNombre: TextoRequeridoSchema.nullable(),
    /** Cobros vigentes del turno: uno anulado después deja de contar, como en el reporte de ventas. */
    vendido: CentimosSchema,
    /** Ingresos registrados en el turno, también los que entraron sin pagar. Sin los anulados. */
    habitaciones: z.number().int().nonnegative(),
    /** Unidades vendidas. Una cantidad con decimales (2,5 m) cuenta hacia arriba. */
    productos: z.number().int().nonnegative(),
    /** Anulaciones hechas en el turno, también de cobros de otro turno. */
    anulaciones: z.number().int().nonnegative(),
  })
  .strict();
export type FilaTurno = z.infer<typeof FilaTurnoSchema>;

/** Turnos abiertos en el periodo, más los que siguen sin cerrar desde antes. Del más nuevo al más antiguo. */
export const ReporteTurnosSchema = z.array(FilaTurnoSchema);
export type ReporteTurnos = z.infer<typeof ReporteTurnosSchema>;

/**
 * Todo lo que pasó en un turno (decisión 47). Los nombres de clientes van en null si quien consulta no puede ver el
 * historial de alquileres. `cierre` va en null mientras la caja sigue abierta (RN-34).
 */
export const RegistroTurnoSchema = z
  .object({
    resumen: FilaTurnoSchema,
    cierre: DetalleCierreSchema.nullable(),
    /** Los emitidos en el turno, del más antiguo al más nuevo, con los compensatorios. */
    tickets: z.array(TicketSchema),
    /** Compensatorios de otro turno que anulan cobros de este. */
    anulacionesPosteriores: z.array(TicketSchema),
    movimientos: z.array(MovimientoCajaSchema),
    /** Ingresos del turno que entraron sin pagar (decisión 44) y qué pasó con esa deuda. */
    sinCobrar: z.array(
      z
        .object({
          alquilerId: IdSchema,
          monto: CentimosSchema,
          registradaEn: FechaISOSchema,
          estado: z.enum(["PENDIENTE", "COBRADA", "ANULADA"]),
        })
        .strict(),
    ),
    /** Habitación y cliente de cada alquiler que aparece en los tickets o en `sinCobrar`. */
    alquileres: z.record(IdSchema, z.object({ habitacionNumero: TextoRequeridoSchema, clienteNombre: TextoRequeridoSchema.nullable() }).strict()),
    /** Número de cada habitación que una venta de tienda tiene de referencia. */
    numerosHabitacion: z.record(IdSchema, TextoRequeridoSchema),
    nombresMetodoPago: z.record(IdSchema, TextoRequeridoSchema),
  })
  .strict();
export type RegistroTurno = z.infer<typeof RegistroTurnoSchema>;

/** Ocupación por habitación de los alquileres ingresados en el periodo (RF-48). No cuenta alquileres anulados. */
export const ReporteOcupacionSchema = z
  .object({
    habitaciones: z.array(
      z
        .object({
          habitacionId: IdSchema,
          numero: z.string(),
          alquileres: z.number().int().nonnegative(),
          horasVendidas: z.number().int().nonnegative(),
          ingresos: CentimosSchema,
        })
        .strict(),
    ),
  })
  .strict();
export type ReporteOcupacion = z.infer<typeof ReporteOcupacionSchema>;

/** Periodo de las estadísticas, en UTC. Hasta un año (con margen para el bisiesto). */
export const EstadisticasConsultaSchema = PeriodoConsultaSchema.refine(
  (p) => Date.parse(p.hasta) - Date.parse(p.desde) <= 366 * 86_400_000,
  { path: ["hasta"], message: "El periodo no puede pasar de un año." },
);

const DiaConTotalSchema = z.object({ dia: z.string(), total: CentimosSchema }).strict();

/**
 * Cuándo se vende más (decisión 49). Solo días de Lima terminados y desde el primer turno registrado: `desde` y `hasta`
 * son los que de verdad se contaron, ambos incluidos, o null si no quedó ninguno. Los promedios son por día, y un
 * promedio es null si en el periodo no hubo un día de esos.
 */
export const EstadisticasSchema = z
  .object({
    /** Día del primer turno de caja: antes no hay datos. null si nunca se abrió uno. */
    primerDia: z.string().nullable(),
    desde: z.string().nullable(),
    hasta: z.string().nullable(),
    total: CentimosSchema,
    habitaciones: CentimosSchema,
    tienda: CentimosSchema,
    porDia: z.array(DiaConTotalSchema),
    /** De lunes a domingo. */
    porDiaSemana: z.array(CentimosSchema.nullable()).length(7),
    /** null con un solo día o con todos iguales. */
    mejorDia: DiaConTotalSchema.nullable(),
    peorDia: DiaConTotalSchema.nullable(),
    promedioFinDeSemana: CentimosSchema.nullable(),
    promedioLaborables: CentimosSchema.nullable(),
    /** Alquileres por día, con un decimal. */
    entradasPorDia: z.number().nonnegative().nullable(),
    /** Lo vendido por turno cerrado, en promedio. */
    porCajero: z.array(
      z.object({ nombre: TextoRequeridoSchema, turnos: z.number().int().positive(), promedio: CentimosSchema }).strict(),
    ),
    /** De la más usada a la menos usada, también las que no se usaron. */
    porHabitacion: ReporteOcupacionSchema.shape.habitaciones,
    porMetodoPago: z.array(z.object({ nombre: TextoRequeridoSchema, total: CentimosSchema }).strict()),
  })
  .strict();
export type Estadisticas = z.infer<typeof EstadisticasSchema>;

/**
 * Clientes frecuentes y ganancia de la tienda del periodo (decisión 40). `clientes`: los que tienen alquileres no
 * anulados que ingresaron en el periodo, de más a menos alquileres (los 10 primeros); null si el usuario no gestiona
 * clientes. `tienda`: líneas de producto de los tickets vigentes; la ganancia usa el costo actual de cada producto y
 * solo cubre los que tienen costo (`ventaConCosto`); null si el usuario no gestiona productos.
 */
export const ReporteClientesYTiendaSchema = z
  .object({
    clientes: z
      .array(
        z
          .object({
            clienteId: IdSchema,
            documento: z.string().nullable(),
            nombre: z.string().nullable(),
            alquileres: z.number().int().positive(),
            /** Tickets vigentes de esos alquileres: ingreso, horas adicionales y productos cobrados con el ingreso. */
            ingresos: CentimosSchema,
          })
          .strict(),
      )
      .nullable(),
    tienda: z
      .object({
        venta: CentimosSchema,
        ventaConCosto: CentimosSchema,
        costo: CentimosSchema,
        /** Puede ser negativa si se vendió por debajo del costo. */
        ganancia: z.number().int(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type ReporteClientesYTienda = z.infer<typeof ReporteClientesYTiendaSchema>;

// --- Habitaciones y limpieza (CU-13 a CU-17) ---

/**
 * Reporte de daño desde limpieza (CU-17). El motivo es recomendado, no obligatorio (RF-41): el cuerpo puede
 * omitirse, y entonces vale como `{ motivo: null }`.
 */
export const ReportarMantenimientoEntradaSchema = z.object({ motivo: TextoRequeridoSchema.nullable() }).strict();
export type ReportarMantenimientoEntrada = z.infer<typeof ReportarMantenimientoEntradaSchema>;

/** Bloqueo administrativo (RF-38): el motivo es obligatorio y lo valida el dominio (REASON_REQUIRED). */
export const BloquearHabitacionEntradaSchema = z.object({ motivo: z.string() }).strict();
export type BloquearHabitacionEntrada = z.infer<typeof BloquearHabitacionEntradaSchema>;

/** Alta o edición de una habitación (RF-36, RF-37). El estado no se edita: solo cambia con sus transiciones. */
export const HabitacionEntradaSchema = z
  .object({ numero: TextoRequeridoSchema, descripcion: TextoRequeridoSchema.nullable(), precioBase: CentimosSchema })
  .strict();
export type HabitacionEntrada = z.infer<typeof HabitacionEntradaSchema>;

// --- Clientes y precios especiales (CU-08, CU-09) ---

/** Búsqueda parcial por documento o nombre (RF-34). */
export const ClientesConsultaSchema = z.object({ q: TextoRequeridoSchema.optional() }).strict();
export type ClientesConsulta = z.infer<typeof ClientesConsultaSchema>;

/** Alta o edición de un cliente: documento, nombre o ambos. */
export const ClienteEntradaSchema = ClienteSchema.innerType()
  .omit({ id: true, veto: true })
  .strict()
  .refine((c) => c.documento !== null || c.nombre !== null, {
    path: ["documento"],
    message: "Un cliente necesita documento o nombre.",
  });
export type ClienteEntrada = z.infer<typeof ClienteEntradaSchema>;

/** Vetar (`vetado: true`) o quitar el veto, con motivo obligatorio en los dos casos (decisión 35). */
export const VetoClienteEntradaSchema = z.object({ vetado: z.boolean(), motivo: z.string() }).strict();
export type VetoClienteEntrada = z.infer<typeof VetoClienteEntradaSchema>;

/** Eliminar un cliente sin alquileres (`DELETE /clientes/:id`), con motivo obligatorio (decisión 36). */
export const EliminarClienteEntradaSchema = z.object({ motivo: z.string() }).strict();
export type EliminarClienteEntrada = z.infer<typeof EliminarClienteEntradaSchema>;

/** Alta de precio especial (RF-16). Si la combinación ya existe responde CLIENT_ROOM_PRICE_ALREADY_EXISTS. */
export const CrearPrecioEspecialEntradaSchema = z
  .object({ habitacionId: IdSchema, precio: CentimosSchema })
  .strict();
export type CrearPrecioEspecialEntrada = z.infer<typeof CrearPrecioEspecialEntradaSchema>;

/** Edición del monto (RF-18). */
export const EditarPrecioEspecialEntradaSchema = z.object({ precio: CentimosSchema }).strict();
export type EditarPrecioEspecialEntrada = z.infer<typeof EditarPrecioEspecialEntradaSchema>;

export const PrecioEspecialRespuestaSchema = PrecioEspecialClienteSchema;

// --- Usuarios (CU-23) ---

/** Longitud mínima de contraseña: decisión del proyecto, el SRS no fija una (README decisión 16). */
export const CONTRASENA_MINIMA = 8;
export const ContrasenaSchema = z.string().min(CONTRASENA_MINIMA).max(128);


/** Alta de una cuenta individual (RN-40). La contraseña nunca vuelve en una respuesta. */
export const CrearUsuarioEntradaSchema = z
  .object({ nombreUsuario: TextoRequeridoSchema, contrasena: ContrasenaSchema, rangoIds: z.array(IdSchema).min(1) })
  .strict()
  .refine((u) => sonUnicos(u.rangoIds), { path: ["rangoIds"], message: "Un rango no se asigna dos veces." });
export type CrearUsuarioEntrada = z.infer<typeof CrearUsuarioEntradaSchema>;

/** Edición, desactivación y asignación de rangos (RF-45). Desactivar reemplaza a eliminar. */
export const EditarUsuarioEntradaSchema = z
  .object({ nombreUsuario: TextoRequeridoSchema, activo: z.boolean(), rangoIds: z.array(IdSchema).min(1) })
  .strict()
  .refine((u) => sonUnicos(u.rangoIds), { path: ["rangoIds"], message: "Un rango no se asigna dos veces." });
export type EditarUsuarioEntrada = z.infer<typeof EditarUsuarioEntradaSchema>;

/** Nueva contraseña fijada por el Administrador. */
export const CambiarContrasenaEntradaSchema = z.object({ contrasena: ContrasenaSchema }).strict();
export type CambiarContrasenaEntrada = z.infer<typeof CambiarContrasenaEntradaSchema>;

export const UsuarioRespuestaSchema = UsuarioSchema;
export const RangoRespuestaSchema = RangoSchema;

// --- Rangos (CU-24; RN-41, RF-62) ---

/**
 * Alta o edición de un rango: nombre único y permisos del catálogo fijo, sin repetir. Editar un rango
 * rige de inmediato para todos los usuarios que lo tienen (RF-63).
 */
export const RangoEntradaSchema = RangoSchema.innerType()
  .omit({ id: true })
  .strict()
  .refine((r) => sonUnicos(r.permisos), { path: ["permisos"], message: "Un permiso no se repite en un rango." });
export type RangoEntrada = z.infer<typeof RangoEntradaSchema>;

// --- Configuración (CU-27; RN-43, RF-50 a RF-52) ---

/**
 * Se lee y se reemplaza completa. Los parámetros de tiempo y precio solo afectan a los alquileres que
 * empiecen después: cada alquiler guarda su copia (RN-43, RN-44). El comprobante no admite terminología
 * fiscal (RN-39).
 */
export const ConfiguracionEntradaSchema = ConfiguracionGlobalSchema;
export const ConfiguracionRespuestaSchema = ConfiguracionGlobalSchema;

// --- Métodos de pago (RF-54, RN-35) ---

/**
 * Alta o edición de un método de pago. Un método deshabilitado deja de aceptarse al cobrar. `afectaCaja`
 * se fija al crearlo y no se edita (decisión 20).
 */
export const MetodoPagoEntradaSchema = MetodoPagoSchema.omit({ id: true }).strict();
export type MetodoPagoEntrada = z.infer<typeof MetodoPagoEntradaSchema>;
export const MetodoPagoRespuestaSchema = MetodoPagoSchema;

// --- Auditoría (CU-25, RF-46) ---

export const LIMITE_AUDITORIA_MAXIMO = 200;

/**
 * Filtros de la consulta de auditoría; todos se combinan (RF-46). El periodo es [desde, hasta) en UTC.
 * Los resultados van del más reciente al más antiguo; `despuesDe` es el `siguiente` de la página anterior.
 */
export const AuditoriaConsultaSchema = z
  .object({
    usuarioId: IdSchema.optional(),
    accion: AccionAuditoriaSchema.optional(),
    tipoEntidad: TipoEntidadAuditadaSchema.optional(),
    entidadId: IdSchema.optional(),
    desde: FechaISOSchema.optional(),
    hasta: FechaISOSchema.optional(),
    limite: z.coerce.number().int().min(1).max(LIMITE_AUDITORIA_MAXIMO).default(50),
    despuesDe: IdSchema.optional(),
  })
  .strict()
  .refine((c) => c.desde === undefined || c.hasta === undefined || Date.parse(c.desde) < Date.parse(c.hasta), {
    path: ["hasta"],
    message: "hasta debe ser posterior a desde.",
  });
export type AuditoriaConsulta = z.infer<typeof AuditoriaConsultaSchema>;

export const AuditoriaRespuestaSchema = z
  .object({ registros: z.array(RegistroAuditoriaSchema), siguiente: IdSchema.nullable() })
  .strict();
export type AuditoriaRespuesta = z.infer<typeof AuditoriaRespuestaSchema>;

// --- Consulta de tickets (para reimprimir, CU-22) ---

export const LIMITE_TICKETS_MAXIMO = 100;

/**
 * Busca tickets ya emitidos: por número exacto, o los de un periodo [desde, hasta), del más reciente al más
 * antiguo. Es solo lectura: sirve para encontrar el comprobante que se quiere reimprimir.
 */
export const TicketsConsultaSchema = z
  .object({
    numero: z.coerce.number().int().positive().optional(),
    desde: FechaISOSchema.optional(),
    hasta: FechaISOSchema.optional(),
    limite: z.coerce.number().int().min(1).max(LIMITE_TICKETS_MAXIMO).default(50),
  })
  .strict()
  .refine((c) => c.desde === undefined || c.hasta === undefined || Date.parse(c.desde) < Date.parse(c.hasta), {
    path: ["hasta"],
    message: "hasta debe ser posterior a desde.",
  });
export type TicketsConsulta = z.infer<typeof TicketsConsultaSchema>;

// --- Reimpresión (CU-22, RF-44) ---

/**
 * Copia de un comprobante ya emitido: el trabajo queda en cola marcado como copia, y `contenido` trae las
 * líneas de texto tal como se imprimirán, con "COPIA" visible y sin datos del cliente (RN-38, RN-39).
 */
export const ReimpresionRespuestaSchema = z
  .object({ trabajo: TrabajoImpresionSchema, contenido: z.array(z.string()) })
  .strict();
export type ReimpresionRespuesta = z.infer<typeof ReimpresionRespuestaSchema>;
