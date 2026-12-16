import type { Historial, HistorialConsulta } from "@apurimeno/contracts";
import { armarHistorial, describirCobro, estanciaDeVenta } from "@apurimeno/domain";
import { INCLUIR_TICKET, aTicket } from "../mapeo.js";
import type { ContextoServicio } from "./contexto.js";

// Historial del Dashboard (decisión 48 de contracts): habitación, cliente y tienda en una sola lista, y los anulados.

const nombreCliente = (c: { nombre: string | null; documento: string | null }) => c.nombre ?? c.documento ?? "Sin nombre";
const aEstancia = <F extends { habitacionId: string; ingresoEn: Date; cerradoEn: Date | null }>(fila: F) => ({
  fila,
  habitacionId: fila.habitacionId,
  ingresoEn: fila.ingresoEn.toISOString(),
  cerradoEn: fila.cerradoEn?.toISOString() ?? null,
});

export async function historialServicio(ctx: ContextoServicio, consulta: HistorialConsulta): Promise<Historial> {
  const desde = new Date(consulta.desde);
  const hasta = new Date(consulta.hasta);
  const { habitacionId, clienteId } = consulta;
  const metodos = new Map((await ctx.prisma.metodoPago.findMany()).map((m) => [m.id, m.nombre]));

  // Las estancias que tocan el periodo, también las que empezaron antes: sus ventas son de ellas y no van sueltas.
  const estancias = (
    await ctx.prisma.alquiler.findMany({
      where: {
        habitacionId,
        estado: { not: "ANULADO" },
        ingresoEn: { lt: hasta },
        OR: [{ cerradoEn: null }, { cerradoEn: { gte: desde } }],
      },
      include: {
        habitacion: { select: { numero: true } },
        cliente: true,
        deuda: { select: { estado: true, monto: true } },
        turno: { select: { usuario: { select: { nombreUsuario: true } } } },
        tickets: { where: { tipo: "COBRO", estado: "EMITIDO" }, include: INCLUIR_TICKET, orderBy: { numero: "asc" } },
      },
    })
  ).map(aEstancia);
  const delPeriodo = estancias.filter((e) => e.fila.ingresoEn >= desde && (clienteId === undefined || e.fila.clienteId === clienteId));

  // Una estancia que entró en el periodo puede comprar después de que termine.
  const hastaVentas = delPeriodo.some((e) => e.fila.cerradoEn === null)
    ? undefined
    : new Date(Math.max(hasta.getTime() - 1, ...delPeriodo.map((e) => e.fila.cerradoEn?.getTime() ?? 0)));
  const ventas = await ctx.prisma.ticket.findMany({
    where: {
      origen: "VENTA_TIENDA",
      tipo: "COBRO",
      estado: "EMITIDO",
      creadoEn: { gte: desde, lte: hastaVentas },
      habitacionReferenciaId: habitacionId,
    },
    include: { ...INCLUIR_TICKET, habitacionReferencia: { select: { numero: true } }, creadoPor: { select: { nombreUsuario: true } } },
    orderBy: { numero: "asc" },
  });
  const ventasDe = new Map<string, typeof ventas>();
  const sueltas: typeof ventas = [];
  for (const venta of ventas) {
    const estancia = estanciaDeVenta({ habitacionReferenciaId: venta.habitacionReferenciaId, creadoEn: venta.creadoEn.toISOString() }, estancias);
    if (estancia !== null) ventasDe.set(estancia.fila.id, [...(ventasDe.get(estancia.fila.id) ?? []), venta]);
    else if (venta.creadoEn < hasta && clienteId === undefined) sueltas.push(venta);
  }

  const filas = [
    ...delPeriodo.map(({ fila }) => ({
      cuando: fila.ingresoEn.toISOString(),
      alquiler: {
        id: fila.id,
        cerradoEn: fila.cerradoEn?.toISOString() ?? null,
        salidaSinPago: fila.salidaSinPago,
        debe: fila.deuda?.estado === "PENDIENTE" ? fila.deuda.monto : 0,
      },
      habitacionNumero: fila.habitacion.numero,
      cliente: fila.cliente === null ? null : { id: fila.cliente.id, nombre: nombreCliente(fila.cliente) },
      cajeroNombre: fila.turno.usuario.nombreUsuario,
      cobros: [...fila.tickets, ...(ventasDe.get(fila.id) ?? [])].map((t) => describirCobro(aTicket(t), metodos)),
    })),
    ...sueltas.map((venta) => ({
      cuando: venta.creadoEn.toISOString(),
      alquiler: null,
      habitacionNumero: venta.habitacionReferencia?.numero ?? null,
      cliente: null,
      cajeroNombre: venta.creadoPor.nombreUsuario,
      cobros: [describirCobro(aTicket(venta), metodos)],
    })),
  ];
  return armarHistorial(filas, await leerAnulados(ctx, consulta, metodos));
}

/** Los cobros anulados en el periodo, aunque se hubieran cobrado antes. */
async function leerAnulados(ctx: ContextoServicio, consulta: HistorialConsulta, metodos: ReadonlyMap<string, string>) {
  const { habitacionId, clienteId } = consulta;
  const filas = await ctx.prisma.ticket.findMany({
    where: {
      tipo: "COMPENSATORIO",
      creadoEn: { gte: new Date(consulta.desde), lt: new Date(consulta.hasta) },
      ...(habitacionId === undefined ? {} : { OR: [{ alquiler: { habitacionId } }, { habitacionReferenciaId: habitacionId }] }),
    },
    include: {
      ...INCLUIR_TICKET,
      creadoPor: { select: { nombreUsuario: true } },
      alquiler: { select: { cliente: true, habitacion: { select: { numero: true } } } },
      habitacionReferencia: { select: { numero: true } },
      ticketOriginal: { include: INCLUIR_TICKET },
    },
  });
  const idsCodigo = filas.map((f) => aTicket(f).anulacion?.codigoAutorizacionId ?? null).filter((id) => id !== null);
  const codigos = new Map(
    (
      await ctx.prisma.codigoAutorizacion.findMany({
        where: { id: { in: idsCodigo } },
        select: { id: true, generadoPor: { select: { nombreUsuario: true } } },
      })
    ).map((c) => [c.id, c.generadoPor.nombreUsuario]),
  );

  const anulados = [];
  for (const fila of filas) {
    if (fila.ticketOriginal === null) continue;
    const original = aTicket(fila.ticketOriginal);
    const anulacion = aTicket(fila).anulacion;
    let cliente = fila.alquiler?.cliente ?? null;
    if (original.habitacionReferenciaId !== null) {
      // La venta solo guarda la habitación: el cliente es quien la ocupaba, aunque su ingreso también se anulara.
      const ocupantes = await ctx.prisma.alquiler.findMany({
        where: { habitacionId: original.habitacionReferenciaId, ingresoEn: { lte: fila.ticketOriginal.creadoEn } },
        orderBy: { ingresoEn: "desc" },
        take: 1,
        include: { cliente: true },
      });
      cliente = estanciaDeVenta(original, ocupantes.map(aEstancia))?.fila.cliente ?? null;
    }
    if (clienteId !== undefined && cliente?.id !== clienteId) continue;
    anulados.push({
      cobro: describirCobro(original, metodos),
      cobradoEn: original.creadoEn,
      anuladoEn: fila.creadoEn.toISOString(),
      habitacionNumero: fila.alquiler?.habitacion.numero ?? fila.habitacionReferencia?.numero ?? null,
      clienteNombre: cliente === null ? null : nombreCliente(cliente),
      motivo: anulacion?.motivo ?? "",
      anuladoPorNombre: fila.creadoPor.nombreUsuario,
      autorizadoPorNombre: codigos.get(anulacion?.codigoAutorizacionId ?? "") ?? null,
    });
  }
  return anulados;
}
