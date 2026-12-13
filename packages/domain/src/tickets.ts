import {
  TicketSchema,
  type FechaISO,
  type Id,
  type OrigenTicket,
  type Pago,
  type Ticket,
  type Turno,
} from "@apurimeno/contracts";
import { asegurarTurnoAbierto } from "./caja.js";
import { ErrorNegocio } from "./errores.js";
import { asegurarCentimos } from "./interno.js";
import type { Cotizacion } from "./precios.js";

/** Reloj y generador de ids inyectados, para que las funciones sigan siendo puras y probables. */
export interface Contexto {
  ahora: FechaISO;
  generarId: () => Id;
}

/** Pago antes de persistirse: el backend le asigna `id`. */
export type BorradorPago = Omit<Pago, "id">;

/** Pago en efectivo con vuelto (RF-04). El monto recibido debe cubrir el monto a pagar. */
export function pagoEnEfectivo(metodoPagoId: Id, monto: number, montoRecibido: number): BorradorPago {
  asegurarCentimos(monto, "monto");
  asegurarCentimos(montoRecibido, "montoRecibido");
  if (montoRecibido < monto) throw new ErrorNegocio("PAYMENT_INSUFFICIENT");
  return { metodoPagoId, monto, referencia: null, montoRecibido, vuelto: montoRecibido - monto };
}

/** Pago sin vuelto (Yape, Plin, etc.), con número de operación opcional. */
export function pagoSinVuelto(metodoPagoId: Id, monto: number, referencia: string | null): BorradorPago {
  asegurarCentimos(monto, "monto");
  const limpia = referencia?.trim() ?? "";
  return { metodoPagoId, monto, referencia: limpia === "" ? null : limpia, montoRecibido: null, vuelto: null };
}

export interface DatosTicketCobro {
  /** Correlativo asignado por la base de datos en la misma transacción. */
  numero: number;
  origen: OrigenTicket;
  turno: Turno;
  alquilerId: Id | null;
  habitacionReferenciaId: Id | null;
  cotizacion: Cotizacion;
  pagos: readonly BorradorPago[];
  creadoPorId: Id;
}

/**
 * Arma el ticket de un cobro (RN-23, RN-32, RN-36, RN-37). Todo se cobra en el momento: los pagos
 * deben cubrir exactamente el total. El resultado se valida contra `TicketSchema`, que concentra las
 * invariantes del ticket (§21); si no las cumple, es un error de programación y se lanza ZodError.
 */
export function armarTicketCobro(datos: DatosTicketCobro, ctx: Contexto): Ticket {
  asegurarTurnoAbierto(datos.turno);
  const pagado = datos.pagos.reduce((suma, p) => suma + p.monto, 0);
  if (pagado < datos.cotizacion.total) throw new ErrorNegocio("PAYMENT_INSUFFICIENT");
  if (pagado > datos.cotizacion.total) {
    throw new RangeError(`Los pagos (${pagado}) exceden el total (${datos.cotizacion.total}); el excedente es vuelto.`);
  }

  return TicketSchema.parse({
    id: ctx.generarId(),
    numero: datos.numero,
    tipo: "COBRO",
    origen: datos.origen,
    estado: "EMITIDO",
    turnoId: datos.turno.id,
    alquilerId: datos.alquilerId,
    habitacionReferenciaId: datos.habitacionReferenciaId,
    ticketOriginalId: null,
    total: datos.cotizacion.total,
    ajustePuntual: datos.cotizacion.ajustePuntual,
    anulacion: null,
    lineas: datos.cotizacion.lineas.map((l) => ({ id: ctx.generarId(), ...l })),
    pagos: datos.pagos.map((p) => ({ id: ctx.generarId(), ...p })),
    creadoPorId: datos.creadoPorId,
    creadoEn: ctx.ahora,
  });
}

/**
 * Invariantes de un ticket (§21): total = suma de líneas = suma de pagos, líneas según el origen,
 * ajuste solo al alza, reglas del compensatorio, etc. Devuelve los problemas encontrados; vacío si es válido.
 * La fuente única de estas reglas es `TicketSchema` en `@apurimeno/contracts`.
 */
export function validarInvariantesTicket(ticket: unknown): string[] {
  const resultado = TicketSchema.safeParse(ticket);
  if (resultado.success) return [];
  return resultado.error.issues.map((issue) => `${issue.path.join(".") || "ticket"}: ${issue.message}`);
}

/**
 * Reparte los pagos de un cobro entre varios tickets, en orden (decisión 37 de contracts): los pagos cubren primero
 * el primer total, después el siguiente. Un pago que cae en dos tickets se parte; si es en efectivo, cada parte
 * recibe exactamente su monto y la última parte se queda con el resto de lo recibido y todo el vuelto. Así, la suma
 * de montos, de lo recibido y del vuelto es la misma que la del pago original.
 */
export function repartirPagos(pagos: readonly BorradorPago[], totales: readonly number[]): BorradorPago[][] {
  for (const total of totales) asegurarCentimos(total, "total");
  const pagado = pagos.reduce((suma, p) => suma + p.monto, 0);
  const debido = totales.reduce((suma, t) => suma + t, 0);
  if (pagado < debido) throw new ErrorNegocio("PAYMENT_INSUFFICIENT");
  if (pagado > debido) throw new RangeError(`Los pagos (${pagado}) exceden el total (${debido}); el excedente es vuelto.`);

  const resultado: BorradorPago[][] = totales.map(() => []);
  let ticket = 0;
  let falta = totales[0] ?? 0;
  for (const pago of pagos) {
    let resto = pago.monto;
    let recibidoResto = pago.montoRecibido;
    while (resto > 0) {
      while (falta === 0) falta = totales[++ticket] ?? 0;
      const parte = Math.min(resto, falta);
      resto -= parte;
      falta -= parte;
      const ultima = resto === 0;
      if (pago.montoRecibido === null) {
        resultado[ticket]!.push({ ...pago, monto: parte });
      } else {
        const recibido = ultima ? recibidoResto! : parte;
        recibidoResto = recibidoResto! - recibido;
        resultado[ticket]!.push({ ...pago, monto: parte, montoRecibido: recibido, vuelto: recibido - parte });
      }
    }
  }
  return resultado;
}
