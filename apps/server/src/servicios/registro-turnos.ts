import type { FilaTurno, PeriodoConsulta, RegistroTurno, ReporteTurnos } from "@apurimeno/contracts";
import { detallarCierre, puede, resumirActividadTurno } from "@apurimeno/domain";
import { INCLUIR_TICKET, aAlquiler, aMetodoPago, aMovimientoCaja, aTicket, aTurno } from "../mapeo.js";
import { noEncontrado, type ContextoServicio } from "./contexto.js";

// Turnos del Dashboard (decisión 47 de contracts): el servidor lee las filas y los nombres; los totales son del dominio.

const INCLUIR_TURNO = {
  usuario: { select: { nombreUsuario: true } },
  cerradoPor: { select: { nombreUsuario: true } },
  tickets: { include: INCLUIR_TICKET, orderBy: { numero: "asc" } },
  alquileres: true,
} as const;

function leerTurno(ctx: ContextoServicio, id: string) {
  return ctx.prisma.turno.findUnique({ where: { id }, include: INCLUIR_TURNO });
}
type FilaDb = NonNullable<Awaited<ReturnType<typeof leerTurno>>>;

function aFilaTurno(fila: FilaDb): FilaTurno {
  return {
    turno: aTurno(fila),
    cajeroNombre: fila.usuario.nombreUsuario,
    cerradoPorNombre: fila.cerradoPor?.nombreUsuario ?? null,
    ...resumirActividadTurno(fila.id, fila.tickets.map(aTicket), fila.alquileres.map(aAlquiler)),
  };
}

/** Turnos abiertos en el periodo, más los que siguen sin cerrar desde antes. */
export async function reporteTurnosServicio(ctx: ContextoServicio, periodo: PeriodoConsulta): Promise<ReporteTurnos> {
  const hasta = new Date(periodo.hasta);
  const filas = await ctx.prisma.turno.findMany({
    where: { abiertoEn: { lt: hasta }, OR: [{ abiertoEn: { gte: new Date(periodo.desde) } }, { estado: "ABIERTO" }] },
    orderBy: { abiertoEn: "desc" },
    include: INCLUIR_TURNO,
  });
  return filas.map(aFilaTurno);
}

/** Todo lo que pasó en un turno: su cierre, sus cobros, sus movimientos de caja y los ingresos sin pagar. */
export async function registroTurnoServicio(ctx: ContextoServicio, turnoId: string): Promise<RegistroTurno> {
  const fila = await leerTurno(ctx, turnoId);
  if (fila === null) throw noEncontrado("El turno");
  const resumen = aFilaTurno(fila);
  const tickets = fila.tickets.map(aTicket);
  const ids = (valores: (string | null)[]) => [...new Set(valores.filter((v) => v !== null))];

  const deudas = await ctx.prisma.deudaAlquiler.findMany({ where: { alquiler: { turnoId } }, orderBy: { registradaEn: "asc" } });
  const [posteriores, movimientos, metodos, alquileres, habitaciones] = await Promise.all([
    ctx.prisma.ticket.findMany({
      where: { ticketOriginalId: { in: tickets.map((t) => t.id) }, turnoId: { not: turnoId } },
      include: INCLUIR_TICKET,
      orderBy: { numero: "asc" },
    }),
    ctx.prisma.movimientoCaja.findMany({ where: { turnoId }, orderBy: { creadoEn: "asc" } }),
    ctx.prisma.metodoPago.findMany(),
    ctx.prisma.alquiler.findMany({
      where: { id: { in: ids([...tickets.map((t) => t.alquilerId), ...deudas.map((d) => d.alquilerId)]) } },
      select: { id: true, habitacion: { select: { numero: true } }, cliente: { select: { nombre: true, documento: true } } },
    }),
    ctx.prisma.habitacion.findMany({
      where: { id: { in: ids(tickets.map((t) => t.habitacionReferenciaId)) } },
      select: { id: true, numero: true },
    }),
  ]);
  const veClientes = puede(ctx.usuario.permisos, "CONSULTAR_HISTORIAL_ALQUILERES");
  const movs = movimientos.map(aMovimientoCaja);

  return {
    resumen,
    cierre: resumen.turno.estado === "CERRADO" ? detallarCierre(resumen.turno, tickets, movs, metodos.map(aMetodoPago)) : null,
    tickets,
    anulacionesPosteriores: posteriores.map(aTicket),
    movimientos: movs,
    sinCobrar: deudas.map((d) => ({ alquilerId: d.alquilerId, monto: d.monto, registradaEn: d.registradaEn.toISOString(), estado: d.estado })),
    alquileres: Object.fromEntries(
      alquileres.map((a) => [
        a.id,
        { habitacionNumero: a.habitacion.numero, clienteNombre: veClientes ? (a.cliente?.nombre ?? a.cliente?.documento ?? null) : null },
      ]),
    ),
    numerosHabitacion: Object.fromEntries(habitaciones.map((h) => [h.id, h.numero])),
    nombresMetodoPago: Object.fromEntries(metodos.map((m) => [m.id, m.nombre])),
  };
}
