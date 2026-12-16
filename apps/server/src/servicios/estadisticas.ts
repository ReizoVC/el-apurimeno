import type { Estadisticas, PeriodoConsulta } from "@apurimeno/contracts";
import { calcularEstadisticas, resumirVentas } from "@apurimeno/domain";
import { diaLima, diasEntre, periodoDeDias, sumarDias } from "@apurimeno/formato";
import { INCLUIR_TICKET, aTicket } from "../mapeo.js";
import type { ContextoServicio } from "./contexto.js";
import { reporteOcupacionServicio } from "./reportes.js";

/**
 * Estadísticas de un periodo (decisión 49 de contracts). Solo entran los días terminados y desde que el sistema se usa:
 * hoy a medias, o los días anteriores al primer turno, bajarían los promedios.
 */
export async function estadisticasServicio(ctx: ContextoServicio, periodo: PeriodoConsulta): Promise<Estadisticas> {
  const primerTurno = await ctx.prisma.turno.findFirst({ orderBy: { abiertoEn: "asc" }, select: { abiertoEn: true } });
  const primerDia = primerTurno === null ? null : diaLima(primerTurno.abiertoEn);
  const ayer = sumarDias(diaLima(ctx.ahora), -1);
  const pedidoDesde = diaLima(periodo.desde);
  const pedidoHasta = diaLima(new Date(Date.parse(periodo.hasta) - 1));
  const desde = primerDia !== null && primerDia > pedidoDesde ? primerDia : pedidoDesde;
  const hasta = pedidoHasta < ayer ? pedidoHasta : ayer;
  const dias = primerDia === null ? [] : diasEntre(desde, hasta);

  const vacio = dias.length === 0;
  const efectivo = vacio ? null : periodoDeDias(desde, hasta);
  const rango = efectivo === null ? null : { gte: new Date(efectivo.desde), lt: new Date(efectivo.hasta) };
  const tickets = rango === null ? [] : await ctx.prisma.ticket.findMany({ where: { creadoEn: rango }, include: INCLUIR_TICKET });
  const ventas = resumirVentas(tickets.map(aTicket));
  const ocupacion = efectivo === null ? { habitaciones: [] } : await reporteOcupacionServicio(ctx, efectivo);
  const turnos =
    rango === null
      ? []
      : await ctx.prisma.turno.findMany({
          where: { abiertoEn: rango, estado: "CERRADO" },
          // Los vigentes, como en el reporte de ventas.
          select: { usuario: { select: { nombreUsuario: true } }, tickets: { where: { tipo: "COBRO", estado: "EMITIDO" }, select: { total: true } } },
        });
  const metodos = new Map((await ctx.prisma.metodoPago.findMany()).map((m) => [m.id, m.nombre]));

  return {
    primerDia,
    desde: vacio ? null : desde,
    hasta: vacio ? null : hasta,
    ...calcularEstadisticas(
      dias,
      ventas,
      ocupacion.habitaciones.reduce((suma, h) => suma + h.alquileres, 0),
      turnos.map((t) => ({ cajero: t.usuario.nombreUsuario, vendido: t.tickets.reduce((suma, x) => suma + x.total, 0) })),
    ),
    porHabitacion: [...ocupacion.habitaciones].sort((a, b) => b.alquileres - a.alquileres || b.ingresos - a.ingresos),
    porMetodoPago: ventas.porMetodoPago
      .map((m) => ({ nombre: metodos.get(m.metodoPagoId) ?? "Otro", total: m.total }))
      .sort((a, b) => b.total - a.total),
  };
}
