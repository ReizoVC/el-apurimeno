import {
  LIMITE_HISTORIAL_ALQUILERES,
  type Cliente,
  type DetalleAlquiler,
  type FilaHistorialAlquiler,
  type HistorialAlquileresConsulta,
} from "@apurimeno/contracts";
import { INCLUIR_TICKET, aAlquiler, aCliente, aHoraAdicional, aTicket } from "../mapeo.js";
import { noEncontrado, type ContextoServicio } from "./contexto.js";

/**
 * Quién ocupa la habitación (decisión 32): el cliente de un alquiler, solo mientras está abierto. Cerrado o anulado,
 * responde como si no existiera: el cajero no consulta quién estuvo antes.
 */
export async function clienteDeAlquilerServicio(ctx: ContextoServicio, alquilerId: string): Promise<{ cliente: Cliente | null }> {
  const fila = await ctx.prisma.alquiler.findUnique({ where: { id: alquilerId }, include: { cliente: true } });
  if (fila === null || fila.estado !== "ABIERTO") throw noEncontrado("El alquiler abierto");
  return { cliente: fila.cliente === null ? null : aCliente(fila.cliente) };
}

/**
 * Quién alquiló qué habitación (decisión 32): los alquileres más recientes que cumplen el filtro, con su cliente, sus
 * cobros y el usuario del turno en que se registró el ingreso. Solo lectura; la ruta exige `client_pricing.manage`.
 */
export async function historialAlquileresServicio(
  ctx: ContextoServicio,
  consulta: HistorialAlquileresConsulta,
): Promise<FilaHistorialAlquiler[]> {
  const filas = await ctx.prisma.alquiler.findMany({
    where: {
      ...(consulta.habitacionId === undefined ? {} : { habitacionId: consulta.habitacionId }),
      ...(consulta.clienteId === undefined ? {} : { clienteId: consulta.clienteId }),
      ingresoEn: {
        ...(consulta.desde === undefined ? {} : { gte: new Date(consulta.desde) }),
        ...(consulta.hasta === undefined ? {} : { lt: new Date(consulta.hasta) }),
      },
    },
    orderBy: { ingresoEn: "desc" },
    take: LIMITE_HISTORIAL_ALQUILERES,
    include: {
      habitacion: { select: { numero: true } },
      cliente: true,
      turno: { select: { usuario: { select: { nombreUsuario: true } } } },
      tickets: { select: { numero: true, tipo: true, estado: true, total: true }, orderBy: { numero: "asc" } },
    },
  });
  return filas.map((fila) => ({
    alquiler: aAlquiler(fila),
    habitacionNumero: fila.habitacion.numero,
    cliente: fila.cliente === null ? null : aCliente(fila.cliente),
    tickets: fila.tickets,
    registradoPorNombre: fila.turno.usuario.nombreUsuario,
  }));
}

/**
 * Todo un alquiler (decisión 34): estancia, horas adicionales y cobros completos, con los nombres de usuarios y métodos
 * de pago que aparecen. Solo lectura; la ruta exige el mismo permiso que el historial.
 */
export async function detalleAlquilerServicio(ctx: ContextoServicio, alquilerId: string): Promise<DetalleAlquiler> {
  const fila = await ctx.prisma.alquiler.findUnique({
    where: { id: alquilerId },
    include: {
      habitacion: { select: { numero: true } },
      cliente: true,
      turno: { select: { usuario: { select: { nombreUsuario: true } } } },
      horasAdicionales: { orderBy: { creadoEn: "asc" } },
      tickets: { include: INCLUIR_TICKET, orderBy: { numero: "asc" } },
    },
  });
  if (fila === null) throw noEncontrado("El alquiler");
  const tickets = fila.tickets.map(aTicket);
  const idsUsuario = new Set([...tickets.map((t) => t.creadoPorId), ...fila.horasAdicionales.map((h) => h.creadoPorId)]);
  if (fila.cerradoPorId !== null) idsUsuario.add(fila.cerradoPorId);
  const idsMetodo = new Set(tickets.flatMap((t) => t.pagos.map((p) => p.metodoPagoId)));
  const [usuarios, metodos] = await Promise.all([
    ctx.prisma.usuario.findMany({ where: { id: { in: [...idsUsuario] } }, select: { id: true, nombreUsuario: true } }),
    ctx.prisma.metodoPago.findMany({ where: { id: { in: [...idsMetodo] } }, select: { id: true, nombre: true } }),
  ]);
  return {
    alquiler: aAlquiler(fila),
    habitacionNumero: fila.habitacion.numero,
    cliente: fila.cliente === null ? null : aCliente(fila.cliente),
    registradoPorNombre: fila.turno.usuario.nombreUsuario,
    horasAdicionales: fila.horasAdicionales.map(aHoraAdicional),
    tickets,
    nombresUsuario: Object.fromEntries(usuarios.map((u) => [u.id, u.nombreUsuario])),
    nombresMetodoPago: Object.fromEntries(metodos.map((m) => [m.id, m.nombre])),
  };
}
