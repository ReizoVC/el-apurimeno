import {
  AuditoriaRespuestaSchema,
  CategoriaProductoSchema,
  ClienteSchema,
  ConfiguracionRespuestaSchema,
  EstadoActualizacionSchema,
  EstadoEspejoSchema,
  EstadoImpresoraSchema,
  EstadoRespaldosSchema,
  GenerarCodigoAutorizacionRespuestaSchema,
  HabitacionSchema,
  LoginRespuestaSchema,
  LogoComprobanteSchema,
  MetodoPagoRespuestaSchema,
  MovimientoHistorialSchema,
  DetalleAlquilerSchema,
  DeudaSchema,
  FilaHistorialAlquilerSchema,
  MovimientoStockRespuestaSchema,
  PrecioEspecialRespuestaSchema,
  ProductoSchema,
  EstadisticasSchema,
  HistorialSchema,
  RUTAS,
  RangoRespuestaSchema,
  ReimpresionRespuestaSchema,
  RegistroTurnoSchema,
  ReporteOcupacionSchema,
  ReporteTurnosSchema,
  ReporteVentasSchema,
  ReporteClientesYTiendaSchema,
  ReposicionRespuestaSchema,
  RespaldoRespuestaSchema,
  RespuestaErrorSchema,
  SaludRespuestaSchema,
  SincronizacionEspejoRespuestaSchema,
  TableroSchema,
  TicketSchema,
  TurnoRespuestaSchema,
  UsuarioRespuestaSchema,
  type AuditoriaConsulta,
  type ClienteEntrada,
  type HistorialAlquileresConsulta,
  type HistorialConsulta,
  type ConfiguracionGlobal,
  type ConteoStockEntrada,
  type DestinoRespaldo,
  type CrearUsuarioEntrada,
  type EditarUsuarioEntrada,
  type ForzarCierreTurnoEntrada,
  type HabitacionEntrada,
  type MetodoPagoEntrada,
  type OperacionAutorizable,
  type PeriodoConsulta,
  type ProductoEntrada,
  type RangoEntrada,
  type SalidaStockEntrada,
} from "@apurimeno/contracts";
import {
  entornoDeUsuario,
  urlCapacitacion,
  usuarioParaEnviar,
  type Entorno,
} from "@apurimeno/ui/lib/capacitacion";
import type { Sesion } from "./sesion";

// Cliente de la API para el Dashboard. Rutas, cuerpos y respuestas vienen de @apurimeno/contracts
// (Planos §16.1); toda respuesta se valida con su esquema.

/**
 * URL del servidor: `NEXT_PUBLIC_SERVIDOR_URL` (p. ej. http://192.168.1.50:3001). Sin ella, la misma máquina
 * que sirve el Dashboard, en el puerto 3001, como en la app de limpieza.
 *
 * En capacitación, el servidor de capacitación: `NEXT_PUBLIC_SERVIDOR_CAPACITACION_URL`, o el mismo en el
 * puerto 3011.
 */
export function urlServidor(entorno: Entorno = "PRODUCCION"): string {
  const configurada = process.env.NEXT_PUBLIC_SERVIDOR_URL;
  const produccion =
    configurada !== undefined && configurada !== ""
      ? configurada.replace(/\/+$/, "")
      : `${window.location.protocol}//${window.location.hostname}:3001`;
  if (entorno === "PRODUCCION") return produccion;
  return urlCapacitacion(
    produccion,
    process.env.NEXT_PUBLIC_SERVIDOR_CAPACITACION_URL,
  );
}

/** Error de una llamada: `estado` es el HTTP (0 si no hubo respuesta) y `codigo`, el del contrato. */
export class ErrorApi extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string | null,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorApi";
  }
}

export function mensajeDe(error: unknown): string {
  return error instanceof Error && error.message !== ""
    ? error.message
    : "No se pudo completar la operación.";
}

let alSesionInvalida: () => void = () => undefined;
export function registrarSesionInvalida(accion: () => void): void {
  alSesionInvalida = accion;
}

let sesionActual: Sesion | null = null;
export function usarSesion(sesion: Sesion | null): void {
  sesionActual = sesion;
}

type Metodo = "GET" | "POST" | "PUT" | "DELETE";
const SIN_CUERPO = { parse: (): void => undefined };

async function llamar<T>(
  metodo: Metodo,
  ruta: string,
  esquema: { parse: (datos: unknown) => T },
  cuerpo?: unknown,
  /** Solo el login, que todavía no tiene sesión: a qué servidor va. Después, el de la sesión. */
  entorno?: Entorno,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (sesionActual !== null)
    headers["authorization"] = `Bearer ${sesionActual.token}`;
  if (cuerpo !== undefined) headers["content-type"] = "application/json";
  let respuesta: Response;
  try {
    const destino = entorno ?? sesionActual?.entorno ?? "PRODUCCION";
    respuesta = await fetch(`${urlServidor(destino)}${ruta}`, {
      method: metodo,
      headers,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi(
      0,
      null,
      "No se pudo conectar con el servidor. Revise la conexión a la red del local.",
    );
  }
  const texto = await respuesta.text();
  const datos: unknown = texto === "" ? null : (JSON.parse(texto) as unknown);
  if (!respuesta.ok) {
    if (respuesta.status === 401 && sesionActual !== null) alSesionInvalida();
    const error = RespuestaErrorSchema.safeParse(datos);
    throw error.success
      ? new ErrorApi(respuesta.status, error.data.codigo, error.data.mensaje)
      : new ErrorApi(
          respuesta.status,
          null,
          `El servidor respondió con un error (${respuesta.status}).`,
        );
  }
  return esquema.parse(datos);
}

const conId = (plantilla: string, id: string) =>
  plantilla.replace(":id", encodeURIComponent(id));

/** Arma una query string con los valores definidos. */
function query(valores: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [clave, valor] of Object.entries(valores))
    if (valor !== undefined && valor !== "") params.set(clave, String(valor));
  const q = params.toString();
  return q === "" ? "" : `?${q}`;
}

export const servidor = {
  /**
   * La cuenta decide el servidor, antes de llamar a nada: las de capacitación ("capacitacion.…") van al de
   * capacitación; todas las demás, al del local.
   */
  login: (nombreUsuario: string, contrasena: string) =>
    llamar(
      "POST",
      RUTAS.login,
      LoginRespuestaSchema,
      { nombreUsuario: usuarioParaEnviar(nombreUsuario), contrasena },
      entornoDeUsuario(nombreUsuario),
    ),

  // Vista general
  deudas: () => llamar("GET", RUTAS.deudas, DeudaSchema.array()),
  anularDeuda: (id: string, motivo: string) =>
    llamar("POST", conId(RUTAS.anularDeuda, id), SIN_CUERPO, { motivo }),
  tablero: () => llamar("GET", RUTAS.tablero, TableroSchema),
  turnosAbiertos: () =>
    llamar("GET", RUTAS.turnosAbiertos, TurnoRespuestaSchema.array()),
  forzarCierre: (turnoId: string, entrada: ForzarCierreTurnoEntrada) =>
    llamar(
      "POST",
      conId(RUTAS.forzarCierreTurno, turnoId),
      TurnoRespuestaSchema,
      entrada,
    ),

  // Reportes (§25)
  reporteVentas: (p: PeriodoConsulta) =>
    llamar("GET", `${RUTAS.reporteVentas}${query(p)}`, ReporteVentasSchema),
  reporteClientesYTienda: (p: PeriodoConsulta) =>
    llamar(
      "GET",
      `${RUTAS.reporteClientesYTienda}${query(p)}`,
      ReporteClientesYTiendaSchema,
    ),
  reporteTurnos: (p: PeriodoConsulta) =>
    llamar("GET", `${RUTAS.reporteTurnos}${query(p)}`, ReporteTurnosSchema),
  estadisticas: (p: PeriodoConsulta) =>
    llamar("GET", `${RUTAS.estadisticas}${query(p)}`, EstadisticasSchema),
  registroTurno: (id: string) =>
    llamar("GET", conId(RUTAS.registroTurno, id), RegistroTurnoSchema),
  reporteOcupacion: (p: PeriodoConsulta) =>
    llamar(
      "GET",
      `${RUTAS.reporteOcupacion}${query(p)}`,
      ReporteOcupacionSchema,
    ),

  // Habitaciones
  habitaciones: () =>
    llamar("GET", RUTAS.habitaciones, HabitacionSchema.array()),
  crearHabitacion: (e: HabitacionEntrada) =>
    llamar("POST", RUTAS.habitaciones, HabitacionSchema, e),
  editarHabitacion: (id: string, e: HabitacionEntrada) =>
    llamar("PUT", conId(RUTAS.habitacion, id), HabitacionSchema, e),
  bloquearHabitacion: (id: string, motivo: string) =>
    llamar("POST", conId(RUTAS.bloquearHabitacion, id), HabitacionSchema, {
      motivo,
    }),
  marcarHabitacionLimpia: (id: string) =>
    llamar("POST", conId(RUTAS.marcarHabitacionLista, id), HabitacionSchema),
  marcarHabitacionSucia: (id: string) =>
    llamar("POST", conId(RUTAS.marcarHabitacionSucia, id), HabitacionSchema),
  reactivarHabitacion: (id: string) =>
    llamar("POST", conId(RUTAS.reactivarHabitacion, id), HabitacionSchema),

  // Clientes y precios especiales
  buscarClientes: (q: string) =>
    llamar("GET", `${RUTAS.clientes}${query({ q })}`, ClienteSchema.array()),
  crearCliente: (e: ClienteEntrada) =>
    llamar("POST", RUTAS.clientes, ClienteSchema, e),
  editarCliente: (id: string, e: ClienteEntrada) =>
    llamar("PUT", conId(RUTAS.cliente, id), ClienteSchema, e),
  vetoCliente: (id: string, vetado: boolean, motivo: string) =>
    llamar("PUT", conId(RUTAS.vetoCliente, id), ClienteSchema, {
      vetado,
      motivo,
    }),
  eliminarCliente: (id: string, motivo: string) =>
    llamar("DELETE", conId(RUTAS.cliente, id), SIN_CUERPO, { motivo }),
  preciosEspeciales: (clienteId: string) =>
    llamar(
      "GET",
      conId(RUTAS.preciosEspecialesCliente, clienteId),
      PrecioEspecialRespuestaSchema.array(),
    ),
  crearPrecioEspecial: (
    clienteId: string,
    habitacionId: string,
    precio: number,
  ) =>
    llamar(
      "POST",
      conId(RUTAS.preciosEspecialesCliente, clienteId),
      PrecioEspecialRespuestaSchema,
      { habitacionId, precio },
    ),
  editarPrecioEspecial: (
    clienteId: string,
    habitacionId: string,
    precio: number,
  ) =>
    llamar(
      "PUT",
      conId(RUTAS.precioEspecialCliente, clienteId).replace(
        ":habitacionId",
        encodeURIComponent(habitacionId),
      ),
      PrecioEspecialRespuestaSchema,
      { precio },
    ),
  eliminarPrecioEspecial: (clienteId: string, habitacionId: string) =>
    llamar(
      "DELETE",
      conId(RUTAS.precioEspecialCliente, clienteId).replace(
        ":habitacionId",
        encodeURIComponent(habitacionId),
      ),
      SIN_CUERPO,
    ),

  // Aviso de versiones nuevas (decisión 30)
  estadoActualizacion: () =>
    llamar("GET", RUTAS.estadoActualizacion, EstadoActualizacionSchema),
  instalarActualizacion: (version: string) =>
    llamar("POST", RUTAS.instalarActualizacion, EstadoActualizacionSchema, {
      version,
    }),
  salud: () => llamar("GET", RUTAS.salud, SaludRespuestaSchema),

  // Productos e inventario (RF-53, CU-12, CU-29)
  categoriasProducto: () =>
    llamar("GET", RUTAS.categoriasProducto, CategoriaProductoSchema.array()),
  crearCategoriaProducto: (nombre: string) =>
    llamar("POST", RUTAS.categoriasProducto, CategoriaProductoSchema, {
      nombre,
    }),
  renombrarCategoriaProducto: (id: string, nombre: string) =>
    llamar("PUT", conId(RUTAS.categoriaProducto, id), CategoriaProductoSchema, {
      nombre,
    }),
  eliminarCategoriaProducto: (id: string, moverA: string | undefined) =>
    llamar(
      "DELETE",
      `${conId(RUTAS.categoriaProducto, id)}${query({ moverA })}`,
      SIN_CUERPO,
    ),
  /** Todos los productos, también los inactivos: es la vista de gestión. */
  productos: () =>
    llamar(
      "GET",
      `${RUTAS.productos}${query({ incluirInactivos: "true" })}`,
      ProductoSchema.array(),
    ),
  crearProducto: (e: ProductoEntrada) =>
    llamar("POST", RUTAS.productos, ProductoSchema, e),
  editarProducto: (id: string, e: ProductoEntrada) =>
    llamar("PUT", conId(RUTAS.producto, id), ProductoSchema, e),
  reponerProducto: (id: string, cantidad: number) =>
    llamar(
      "POST",
      conId(RUTAS.reponerProducto, id),
      ReposicionRespuestaSchema,
      {
        cantidad,
      },
    ),
  salidaStock: (id: string, e: SalidaStockEntrada) =>
    llamar(
      "POST",
      conId(RUTAS.salidaStock, id),
      MovimientoStockRespuestaSchema,
      e,
    ),
  conteoStock: (id: string, e: ConteoStockEntrada) =>
    llamar(
      "POST",
      conId(RUTAS.conteoStock, id),
      MovimientoStockRespuestaSchema,
      e,
    ),
  historialAlquileres: (c: HistorialAlquileresConsulta) =>
    llamar(
      "GET",
      `${RUTAS.historialAlquileres}${query({ ...c })}`,
      FilaHistorialAlquilerSchema.array(),
    ),
  historial: (c: HistorialConsulta) =>
    llamar("GET", `${RUTAS.historial}${query({ ...c })}`, HistorialSchema),
  detalleAlquiler: (id: string) =>
    llamar("GET", conId(RUTAS.detalleAlquiler, id), DetalleAlquilerSchema),
  movimientosInventario: (productoId: string | undefined) =>
    llamar(
      "GET",
      `${RUTAS.movimientosInventario}${query({ productoId })}`,
      MovimientoHistorialSchema.array(),
    ),

  // Usuarios y rangos
  usuarios: () => llamar("GET", RUTAS.usuarios, UsuarioRespuestaSchema.array()),
  crearUsuario: (e: CrearUsuarioEntrada) =>
    llamar("POST", RUTAS.usuarios, UsuarioRespuestaSchema, e),
  editarUsuario: (id: string, e: EditarUsuarioEntrada) =>
    llamar("PUT", conId(RUTAS.usuario, id), UsuarioRespuestaSchema, e),
  cambiarContrasena: (id: string, contrasena: string) =>
    llamar("PUT", conId(RUTAS.contrasenaUsuario, id), SIN_CUERPO, {
      contrasena,
    }),
  rangos: () => llamar("GET", RUTAS.rangos, RangoRespuestaSchema.array()),
  crearRango: (e: RangoEntrada) =>
    llamar("POST", RUTAS.rangos, RangoRespuestaSchema, e),
  editarRango: (id: string, e: RangoEntrada) =>
    llamar("PUT", conId(RUTAS.rango, id), RangoRespuestaSchema, e),

  // Configuración y métodos de pago
  configuracion: () =>
    llamar("GET", RUTAS.configuracion, ConfiguracionRespuestaSchema),
  cambiarConfiguracion: (c: ConfiguracionGlobal) =>
    llamar("PUT", RUTAS.configuracion, ConfiguracionRespuestaSchema, c),
  metodosPago: () =>
    llamar("GET", RUTAS.metodosPago, MetodoPagoRespuestaSchema.array()),
  crearMetodoPago: (e: MetodoPagoEntrada) =>
    llamar("POST", RUTAS.metodosPago, MetodoPagoRespuestaSchema, e),
  editarMetodoPago: (id: string, e: MetodoPagoEntrada) =>
    llamar("PUT", conId(RUTAS.metodoPago, id), MetodoPagoRespuestaSchema, e),

  // Auditoría y tickets
  auditoria: (c: Partial<AuditoriaConsulta>) =>
    llamar(
      "GET",
      `${RUTAS.auditoria}${query(c as Record<string, string | number | undefined>)}`,
      AuditoriaRespuestaSchema,
    ),
  tickets: (c: { numero?: number; desde?: string; hasta?: string }) =>
    llamar("GET", `${RUTAS.tickets}${query(c)}`, TicketSchema.array()),
  estadoEspejo: () => llamar("GET", RUTAS.estadoEspejo, EstadoEspejoSchema),
  estadoImpresora: () =>
    llamar("GET", RUTAS.estadoImpresora, EstadoImpresoraSchema),
  /** El logotipo que imprime el servidor, para la vista previa de la Configuración; null si imprime sin él. */
  logoComprobante: () =>
    llamar("GET", RUTAS.logoComprobante, LogoComprobanteSchema),
  /** Espera a que termine la vuelta: devuelve el resultado, o el error en `estado.ultimoError`. */
  sincronizarEspejo: (completo: boolean) =>
    llamar(
      "POST",
      RUTAS.sincronizarEspejo,
      SincronizacionEspejoRespuestaSchema,
      { completo },
    ),
  estadoRespaldos: () =>
    llamar("GET", RUTAS.estadoRespaldos, EstadoRespaldosSchema),
  /** Espera a que termine la copia: devuelve el resultado, o el error en el estado del destino. */
  respaldar: (destino: DestinoRespaldo) =>
    llamar("POST", RUTAS.respaldar, RespaldoRespuestaSchema, { destino }),
  generarCodigoAutorizacion: (operacion: OperacionAutorizable) =>
    llamar(
      "POST",
      RUTAS.generarCodigoAutorizacion,
      GenerarCodigoAutorizacionRespuestaSchema,
      { operacion },
    ),
  reimprimir: (ticketId: string) =>
    llamar(
      "POST",
      conId(RUTAS.reimprimirTicket, ticketId),
      ReimpresionRespuestaSchema,
    ),
};
