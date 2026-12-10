import { LIMITE_HISTORIAL_ALQUILERES, type Cliente, type FilaHistorialAlquiler, type HistorialAlquileresConsulta } from "@apurimeno/contracts";
import { aAlquiler, aCliente } from "../mapeo.js";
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
