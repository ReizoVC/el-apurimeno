import {
  MAX_CIERRES_RECHAZADOS_SIN_CODIGO,
  MetodoPagoSchema,
  TurnoSchema,
  type Centimos,
  type CentimosConSigno,
  type FechaISO,
  type Id,
  type MetodoPago,
  type MovimientoCaja,
  type DetalleCierre,
  type Ticket,
  type TipoMovimientoCaja,
  type Turno,
} from "@apurimeno/contracts";
import { ErrorNegocio } from "./errores.js";
import { asegurarCentimos, asegurarEnteroPositivo, motivoRequerido } from "./interno.js";

/**
 * ¿El próximo intento de cierre del turno propio exige un código de autorización (decisión 25)? Sí, cuando ya hubo
 * `MAX_CIERRES_RECHAZADOS_SIN_CODIGO` intentos rechazados por diferencia sin comentario. Cada intento desde ahí
 * consume un código: el "no coincide" no puede servir para adivinar el esperado probando montos (RN-34).
 */
export function cierreExigeCodigo(rechazosPrevios: number): boolean {
  if (!Number.isSafeInteger(rechazosPrevios) || rechazosPrevios < 0) {
    throw new RangeError(`Cantidad de rechazos inválida: ${rechazosPrevios}`);
  }
  return rechazosPrevios >= MAX_CIERRES_RECHAZADOS_SIN_CODIGO;
}

/** Ningún cobro ni movimiento de caja sin turno abierto (RN-32). */
export function asegurarTurnoAbierto(turno: Pick<Turno, "estado">): void {
  if (turno.estado !== "ABIERTO") throw new ErrorNegocio("SHIFT_NOT_OPEN");
}

/**
 * Efectivo esperado al cierre (RN-33, RN-35, RF-27):
 * inicial + pagos en métodos que afectan caja + ingresos manuales − retiros manuales.
 * Se suman los pagos de todos los tickets del turno. Un ticket compensatorio trae pagos negativos,
 * así que una devolución en efectivo resta del cajón en el que se hizo.
 */
export function calcularEfectivoEsperado(
  turno: Pick<Turno, "id" | "efectivoInicial">,
  tickets: readonly Ticket[],
  movimientos: readonly MovimientoCaja[],
  metodosPago: readonly MetodoPago[],
): CentimosConSigno {
  const afectaCaja = new Map(metodosPago.map((m) => [m.id, m.afectaCaja]));
  let esperado = turno.efectivoInicial;

  for (const ticket of tickets) {
    if (ticket.turnoId !== turno.id) throw new RangeError(`El ticket ${ticket.id} es de otro turno.`);
    for (const pago of ticket.pagos) {
      const afecta = afectaCaja.get(pago.metodoPagoId);
      if (afecta === undefined) throw new RangeError(`Método de pago desconocido: ${pago.metodoPagoId}`);
      if (afecta) esperado += pago.monto;
    }
  }
  for (const movimiento of movimientos) {
    if (movimiento.turnoId !== turno.id) throw new RangeError(`El movimiento ${movimiento.id} es de otro turno.`);
    esperado += movimiento.tipo === "INGRESO" ? movimiento.monto : -movimiento.monto;
  }
  return esperado;
}

/**
 * Detalle del cierre (decisión 46 de contracts). Solo de un turno cerrado: antes revelaría el esperado (RN-34).
 * Un cobro anulado sigue en `cobrado`, y su compensatorio suma en `devuelto` del turno que devolvió el dinero.
 */
export function detallarCierre(
  turno: Pick<Turno, "id" | "estado">,
  tickets: readonly Ticket[],
  movimientos: readonly MovimientoCaja[],
  metodosPago: readonly MetodoPago[],
): DetalleCierre {
  if (turno.estado !== "CERRADO") {
    throw new ErrorNegocio("INVALID_STATE_TRANSITION", "El detalle se ve al cerrar la caja.");
  }
  const totales = new Map<Id, { cobrado: Centimos; devuelto: Centimos }>();
  for (const ticket of tickets) {
    if (ticket.turnoId !== turno.id) throw new RangeError(`El ticket ${ticket.id} es de otro turno.`);
    for (const pago of ticket.pagos) {
      const metodo = totales.get(pago.metodoPagoId) ?? { cobrado: 0, devuelto: 0 };
      if (ticket.tipo === "COMPENSATORIO") metodo.devuelto -= pago.monto;
      else metodo.cobrado += pago.monto;
      totales.set(pago.metodoPagoId, metodo);
    }
  }
  const conocidos = new Set(metodosPago.map((m) => m.id));
  for (const id of totales.keys()) {
    if (!conocidos.has(id)) throw new RangeError(`Método de pago desconocido: ${id}`);
  }
  const sumar = (tipo: TipoMovimientoCaja) =>
    movimientos.reduce((suma, m) => {
      if (m.turnoId !== turno.id) throw new RangeError(`El movimiento ${m.id} es de otro turno.`);
      return m.tipo === tipo ? suma + m.monto : suma;
    }, 0);
  return {
    turnoId: turno.id,
    porMetodoPago: metodosPago.flatMap((m) => {
      const total = totales.get(m.id);
      return total === undefined ? [] : [{ metodoPagoId: m.id, nombre: m.nombre, afectaCaja: m.afectaCaja, ...total }];
    }),
    anulaciones: tickets.filter((t) => t.tipo === "COMPENSATORIO").length,
    devuelto: [...totales.values()].reduce((suma, t) => suma + t.devuelto, 0),
    ingresosManuales: sumar("INGRESO"),
    retirosManuales: sumar("RETIRO"),
  };
}

function comentarioOpcional(comentario: string | null | undefined): string | null {
  const limpio = comentario?.trim() ?? "";
  return limpio === "" ? null : limpio;
}

/**
 * Cierre normal con arqueo ciego (RN-34, RF-28): recibe el efectivo contado por el cajero,
 * que se pide antes de mostrarle el esperado. Una diferencia no impide cerrar (escenario 31.4),
 * pero si el contado no coincide con el esperado se exige un comentario (decisión 15 de contracts).
 */
export function cerrarTurno(
  turno: Turno,
  datos: {
    efectivoContado: Centimos;
    efectivoEsperado: CentimosConSigno;
    comentario: string | null;
    ahora: FechaISO;
  },
): Turno {
  asegurarTurnoAbierto(turno);
  asegurarCentimos(datos.efectivoContado, "efectivoContado");
  const diferencia = datos.efectivoContado - datos.efectivoEsperado;
  const comentarioCierre = diferencia === 0 ? comentarioOpcional(datos.comentario) : motivoRequerido(datos.comentario);
  return TurnoSchema.parse({
    ...turno,
    estado: "CERRADO",
    cerradoEn: datos.ahora,
    cerradoPorId: turno.usuarioId,
    cierreForzado: false,
    efectivoContado: datos.efectivoContado,
    efectivoEsperado: datos.efectivoEsperado,
    diferencia,
    comentarioCierre,
  });
}

/** Cierre forzado por un Administrador de un turno ajeno (CU-20, RF-43). El conteo y el comentario son opcionales. */
export function forzarCierreTurno(
  turno: Turno,
  datos: {
    cerradoPorId: Id;
    efectivoContado: Centimos | null;
    efectivoEsperado: CentimosConSigno;
    comentario: string | null;
    ahora: FechaISO;
  },
): Turno {
  asegurarTurnoAbierto(turno);
  if (datos.cerradoPorId === turno.usuarioId) throw new ErrorNegocio("INVALID_STATE_TRANSITION");
  if (datos.efectivoContado !== null) asegurarCentimos(datos.efectivoContado, "efectivoContado");
  return TurnoSchema.parse({
    ...turno,
    estado: "CERRADO",
    cerradoEn: datos.ahora,
    cerradoPorId: datos.cerradoPorId,
    cierreForzado: true,
    efectivoContado: datos.efectivoContado,
    efectivoEsperado: datos.efectivoEsperado,
    diferencia: datos.efectivoContado === null ? null : datos.efectivoContado - datos.efectivoEsperado,
    comentarioCierre: comentarioOpcional(datos.comentario),
  });
}

/** Movimiento manual de caja antes de persistirse (RF-42). */
export interface BorradorMovimientoCaja {
  turnoId: Id;
  tipo: TipoMovimientoCaja;
  monto: Centimos;
  motivo: string;
}

/** Valida un movimiento manual: turno abierto, monto positivo y motivo (RN-32, RF-42). */
export function prepararMovimientoCaja(
  turno: Pick<Turno, "id" | "estado">,
  tipo: TipoMovimientoCaja,
  monto: number,
  motivo: string,
): BorradorMovimientoCaja {
  asegurarTurnoAbierto(turno);
  asegurarEnteroPositivo(monto, "monto");
  return { turnoId: turno.id, tipo, monto, motivo: motivoRequerido(motivo) };
}

/**
 * Edición de un método de pago (RF-54): nombre, número de referencia y habilitación. `afectaCaja` no se
 * cambia: el efectivo esperado de un turno abierto se calcula con el valor actual del método, así que
 * cambiarlo alteraría arqueos ya en curso (RN-35). Para otro comportamiento se crea un método nuevo y se
 * deshabilita el anterior (decisión 20 de contracts).
 */
export function editarMetodoPago(previo: MetodoPago, datos: Omit<MetodoPago, "id">): MetodoPago {
  if (datos.afectaCaja !== previo.afectaCaja) {
    throw new ErrorNegocio(
      "INVALID_STATE_TRANSITION",
      "No se puede cambiar si un método afecta la caja: cree un método nuevo y deshabilite este.",
    );
  }
  return MetodoPagoSchema.parse({ id: previo.id, ...datos });
}
