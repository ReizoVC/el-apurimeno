import type { AnuladoHistorial, CobroHistorial, FilaHistorial, Historial, Ticket } from "@apurimeno/contracts";
import { MILESIMAS_POR_UNIDAD } from "@apurimeno/contracts";
import { ms } from "./interno.js";

// Historial del Dashboard (decisión 48 de contracts).

/** Qué se cobró en un ticket, sin los datos internos. Sirve para el cobro original, no para su compensatorio. */
export function describirCobro(ticket: Ticket, nombreMetodo: ReadonlyMap<string, string>): CobroHistorial {
  return {
    ticketId: ticket.id,
    origen: ticket.origen,
    horas: ticket.lineas.filter((l) => l.tipo === "HORA_ADICIONAL").reduce((suma, l) => suma + l.cantidad / MILESIMAS_POR_UNIDAD, 0),
    productos: ticket.lineas.filter((l) => l.tipo === "PRODUCTO").map((l) => ({ descripcion: l.descripcion, cantidad: l.cantidad })),
    monto: ticket.total,
    metodosPago: [...new Set(ticket.pagos.map((p) => nombreMetodo.get(p.metodoPagoId) ?? "Otro"))],
  };
}

/** Lo mínimo de un alquiler para saber si una venta se hizo durante la estancia. */
export interface Estancia {
  habitacionId: string;
  ingresoEn: string;
  cerradoEn: string | null;
}

/**
 * El alquiler al que pertenece una venta de tienda: la venta solo guarda la habitación (RES-02), así que es quien la
 * ocupaba en ese momento. Si una salida y un ingreso coinciden en el instante, gana el que acaba de entrar.
 */
export function estanciaDeVenta<E extends Estancia>(
  venta: Pick<Ticket, "habitacionReferenciaId" | "creadoEn">,
  estancias: readonly E[],
): E | null {
  const t = ms(venta.creadoEn);
  return estancias
    .filter((e) => e.habitacionId === venta.habitacionReferenciaId && ms(e.ingresoEn) <= t && (e.cerradoEn === null || t <= ms(e.cerradoEn)))
    .reduce<E | null>((ultima, e) => (ultima === null || ms(e.ingresoEn) > ms(ultima.ingresoEn) ? e : ultima), null);
}

const sumar = (cobros: readonly CobroHistorial[]) => cobros.reduce((suma, c) => suma + c.monto, 0);

/** Ordena lo más nuevo primero y calcula los totales. Los montos de cada fila salen de sus cobros. */
export function armarHistorial(
  filas: readonly Omit<FilaHistorial, "totalHabitacion" | "totalTienda">[],
  anulados: readonly AnuladoHistorial[],
): Historial {
  const conTotales = filas
    .map((f): FilaHistorial => {
      const tienda = sumar(f.cobros.filter((c) => c.origen === "VENTA_TIENDA"));
      return { ...f, totalHabitacion: sumar(f.cobros) - tienda, totalTienda: tienda };
    })
    .sort((a, b) => ms(b.cuando) - ms(a.cuando));

  const alquileres = conTotales.filter((f) => f.alquiler !== null);
  const visitas = new Map<string, { nombre: string; veces: number }>();
  for (const { cliente } of alquileres) {
    if (cliente === null) continue;
    visitas.set(cliente.id, { nombre: cliente.nombre, veces: (visitas.get(cliente.id)?.veces ?? 0) + 1 });
  }
  const [primero, segundo] = [...visitas.values()].sort((a, b) => b.veces - a.veces);

  const trabajadores = new Map<string, { nombre: string; cantidad: number; monto: number }>();
  for (const a of anulados) {
    const previo = trabajadores.get(a.anuladoPorNombre) ?? { nombre: a.anuladoPorNombre, cantidad: 0, monto: 0 };
    trabajadores.set(a.anuladoPorNombre, { ...previo, cantidad: previo.cantidad + 1, monto: previo.monto + a.cobro.monto });
  }

  return {
    filas: conTotales,
    resumen: {
      habitaciones: conTotales.reduce((suma, f) => suma + f.totalHabitacion, 0),
      tienda: conTotales.reduce((suma, f) => suma + f.totalTienda, 0),
      ventasTienda: conTotales.flatMap((f) => f.cobros).filter((c) => c.origen === "VENTA_TIENDA").length,
      alquileres: alquileres.length,
      clientes: visitas.size,
      // Con empate o una sola visita no hay un cliente que destacar.
      masFrecuente: primero !== undefined && primero.veces > (segundo?.veces ?? 1) ? primero : null,
    },
    anulados: [...anulados].sort((a, b) => ms(b.anuladoEn) - ms(a.anuladoEn)),
    resumenAnulados: {
      cantidad: anulados.length,
      monto: sumar(anulados.map((a) => a.cobro)),
      porTrabajador: [...trabajadores.values()].sort((a, b) => b.monto - a.monto || b.cantidad - a.cantidad),
    },
  };
}
