import { randomUUID } from "node:crypto";
import {
  AjustePuntualSchema,
  CotizacionSchema,
  type CobrarDeudaEntrada,
  type Deuda,
  type RegistrarIngresoSinCobrarEntrada,
  type RegistrarIngresoSinCobrarRespuesta,
  type Ticket,
} from "@apurimeno/contracts";
import {
  ErrorNegocio,
  armarTicketCobro,
  exigirIngresoPermitido,
  iniciarAlquiler,
  motivoRequerido,
  reglaAjusteIngreso,
} from "@apurimeno/domain";
import { auditar } from "../auditoria.js";
import type { PrismaClient, Transaccion } from "../db.js";
import { esViolacionUnica } from "../errores.js";
import type { Prisma } from "../generated/prisma/client.js";
import { aAlquiler, aCliente, datosAlquiler, datosTicket, jsonONulo } from "../mapeo.js";
import { encolarComprobante } from "../impresion/cola.js";
import { conAjuste, leerHabitacion, leerTicket, preciosEspecialesDe } from "./alquileres.js";
import { construirPagos, siguienteNumeroTicket, unaSolaVez } from "./cobros.js";
import { contextoDominio, noEncontrado, parametrosVigentes, type ContextoServicio } from "./contexto.js";
import { turnoAbiertoDe } from "./turnos.js";

// Decisión 44: habitaciones que se entregan sin cobrar, porque paga otra persona que llega después. La deuda guarda lo
// cotizado; el ticket se emite al cobrarla, en el turno de quien cobra, y así el arqueo y las ventas cuadran solos.

const INCLUIR_DEUDA = {
  alquiler: { include: { habitacion: { select: { numero: true } }, cliente: true } },
  registradaPor: { select: { nombreUsuario: true } },
} satisfies Prisma.DeudaAlquilerInclude;

type FilaDeuda = Prisma.DeudaAlquilerGetPayload<{ include: typeof INCLUIR_DEUDA }>;

function aDeuda(fila: FilaDeuda): Deuda {
  const { cliente } = fila.alquiler;
  if (cliente === null) throw new Error(`La deuda ${fila.id} no tiene cliente.`);
  return {
    id: fila.id,
    alquilerId: fila.alquilerId,
    habitacionNumero: fila.alquiler.habitacion.numero,
    cliente: aCliente(cliente),
    monto: fila.monto,
    registradaEn: fila.registradaEn.toISOString(),
    registradaPorNombre: fila.registradaPor.nombreUsuario,
    alquilerAbierto: fila.alquiler.estado === "ABIERTO",
    motivoSalida: fila.motivoSalida,
  };
}

/** Las deudas pendientes, de la más reciente a la más antigua. */
export async function listarDeudas(ctx: ContextoServicio): Promise<Deuda[]> {
  const filas = await ctx.prisma.deudaAlquiler.findMany({
    where: { estado: "PENDIENTE" },
    orderBy: { registradaEn: "desc" },
    include: INCLUIR_DEUDA,
  });
  return filas.map(aDeuda);
}

async function ingresoPorClave(prisma: PrismaClient, clave: string): Promise<RegistrarIngresoSinCobrarRespuesta | null> {
  const fila = await prisma.deudaAlquiler.findUnique({ where: { claveIdempotencia: clave }, include: INCLUIR_DEUDA });
  if (fila === null) return null;
  return { alquiler: aAlquiler(fila.alquiler), habitacion: await leerHabitacion(prisma, fila.alquiler.habitacionId), deuda: aDeuda(fila) };
}

/**
 * Ingreso sin cobrar: alquiler, habitación ocupada, deuda y auditoría en una transacción. No emite ticket ni imprime.
 * Reintentar con la misma clave devuelve el mismo ingreso (RF-59).
 */
export async function registrarIngresoSinCobrarServicio(
  ctx: ContextoServicio,
  entrada: RegistrarIngresoSinCobrarEntrada,
  clave: string,
): Promise<{ resultado: RegistrarIngresoSinCobrarRespuesta; repetido: boolean }> {
  const previo = await ingresoPorClave(ctx.prisma, clave);
  if (previo !== null) return { resultado: previo, repetido: true };
  try {
    const resultado = await ctx.prisma.$transaction(async (tx) => {
      const turno = await turnoAbiertoDe(tx, ctx.usuario.id);
      const { parametros } = await parametrosVigentes(tx);
      const filaCliente = entrada.clienteId === null ? null : await tx.cliente.findUnique({ where: { id: entrada.clienteId } });
      if (entrada.clienteId !== null && filaCliente === null) throw noEncontrado("El cliente");
      // Sin código: un cliente vetado no puede dejar la habitación a deuda.
      exigirIngresoPermitido(filaCliente === null ? null : aCliente(filaCliente), false);
      const ingreso = iniciarAlquiler(
        {
          habitacion: await leerHabitacion(tx, entrada.habitacionId),
          clienteId: entrada.clienteId,
          preciosEspeciales: await preciosEspecialesDe(tx, entrada.clienteId),
          parametros,
          horasAdicionalesAlIngreso: entrada.horasAdicionalesAlIngreso,
          turno,
        },
        contextoDominio(ctx.ahora),
      );
      const cotizacion = conAjuste(ingreso.cotizacion, entrada.ajuste, ctx.usuario, reglaAjusteIngreso(ingreso.cotizacion));
      const ocupada = await tx.habitacion.updateMany({
        where: { id: ingreso.habitacion.id, estado: "LIBRE" },
        data: { estado: ingreso.habitacion.estado },
      });
      if (ocupada.count === 0) throw new ErrorNegocio("ROOM_NOT_AVAILABLE");
      await tx.alquiler.create({ data: datosAlquiler(ingreso.alquiler) });
      const deuda = aDeuda(
        await tx.deudaAlquiler.create({
          data: {
            id: randomUUID(),
            alquilerId: ingreso.alquiler.id,
            estado: "PENDIENTE",
            monto: cotizacion.total,
            lineas: cotizacion.lineas,
            ajustePuntual: jsonONulo(cotizacion.ajustePuntual),
            registradaPorId: ctx.usuario.id,
            registradaEn: ctx.ahora,
            claveIdempotencia: clave,
          },
          include: INCLUIR_DEUDA,
        }),
      );
      await auditar(
        tx,
        {
          usuarioId: ctx.usuario.id,
          accion: "DEUDA_REGISTRADA",
          tipoEntidad: "ALQUILER",
          entidadId: ingreso.alquiler.id,
          valorNuevo: { alquiler: ingreso.alquiler, deudaId: deuda.id, monto: deuda.monto, ajustePuntual: cotizacion.ajustePuntual },
          motivo: cotizacion.ajustePuntual?.motivo ?? null,
        },
        ctx.ahora,
      );
      return { alquiler: ingreso.alquiler, habitacion: ingreso.habitacion, deuda };
    });
    return { resultado, repetido: false };
  } catch (error) {
    if (esViolacionUnica(error)) {
      // La misma solicitud llegó dos veces a la vez, u otro cajero ocupó la habitación (T-15).
      const ganador = await ingresoPorClave(ctx.prisma, clave);
      if (ganador !== null) return { resultado: ganador, repetido: true };
      throw new ErrorNegocio("ROOM_NOT_AVAILABLE");
    }
    throw error;
  }
}

async function leerPendiente(tx: Transaccion, id: string): Promise<FilaDeuda> {
  const fila = await tx.deudaAlquiler.findUnique({ where: { id }, include: INCLUIR_DEUDA });
  if (fila === null) throw noEncontrado("La deuda");
  if (fila.estado !== "PENDIENTE") throw yaResuelta();
  return fila;
}

const yaResuelta = () => new ErrorNegocio("INVALID_STATE_TRANSITION", "Esta deuda ya fue cobrada o anulada.");

/** Cobra la deuda completa, con la habitación ocupada o después de la salida. Emite el ticket del ingreso. */
export async function cobrarDeudaServicio(ctx: ContextoServicio, id: string, entrada: CobrarDeudaEntrada, clave: string) {
  return unaSolaVez<Ticket>(
    ctx.prisma,
    clave,
    { tipo: "COBRO", origen: "INGRESO_ALQUILER" },
    async (ticketId) => {
      const deuda = await ctx.prisma.deudaAlquiler.findUnique({ where: { ticketId }, select: { id: true } });
      if (deuda?.id !== id) throw new ErrorNegocio("INVALID_STATE_TRANSITION", "La clave de idempotencia pertenece a otro cobro.");
      return leerTicket(ctx.prisma, ticketId);
    },
    () =>
      ctx.prisma.$transaction(async (tx) => {
        const turno = await turnoAbiertoDe(tx, ctx.usuario.id);
        const deuda = await leerPendiente(tx, id);
        const ticket = armarTicketCobro(
          {
            numero: await siguienteNumeroTicket(tx),
            origen: "INGRESO_ALQUILER",
            turno,
            alquilerId: deuda.alquilerId,
            habitacionReferenciaId: null,
            cotizacion: {
              lineas: CotizacionSchema.shape.lineas.parse(deuda.lineas),
              total: deuda.monto,
              ajustePuntual: AjustePuntualSchema.nullable().parse(deuda.ajustePuntual),
            },
            pagos: await construirPagos(tx, entrada.pagos),
            creadoPorId: ctx.usuario.id,
          },
          contextoDominio(ctx.ahora),
        );
        await tx.ticket.create({ data: datosTicket(ticket, clave) });
        const cobrada = await tx.deudaAlquiler.updateMany({
          where: { id, estado: "PENDIENTE" },
          data: { estado: "COBRADA", ticketId: ticket.id },
        });
        if (cobrada.count === 0) throw yaResuelta();
        await encolarComprobante(tx, ticket.id, false, ctx.ahora, randomUUID());
        await auditar(
          tx,
          {
            usuarioId: ctx.usuario.id,
            accion: "DEUDA_COBRADA",
            tipoEntidad: "ALQUILER",
            entidadId: deuda.alquilerId,
            valorNuevo: { deudaId: id, ticketId: ticket.id, total: ticket.total },
          },
          ctx.ahora,
        );
        return ticket;
      }),
  );
}

/** Da por perdida una deuda, con motivo. No cambia el alquiler ni la habitación. */
export async function anularDeudaServicio(ctx: ContextoServicio, id: string, motivoEntrada: string): Promise<void> {
  await ctx.prisma.$transaction(async (tx) => {
    const deuda = await leerPendiente(tx, id);
    const motivo = motivoRequerido(motivoEntrada);
    const { count } = await tx.deudaAlquiler.updateMany({ where: { id, estado: "PENDIENTE" }, data: { estado: "ANULADA" } });
    if (count === 0) throw yaResuelta();
    await auditar(
      tx,
      {
        usuarioId: ctx.usuario.id,
        accion: "DEUDA_ANULADA",
        tipoEntidad: "ALQUILER",
        entidadId: deuda.alquilerId,
        valorPrevio: aDeuda(deuda),
        motivo,
      },
      ctx.ahora,
    );
  });
}
