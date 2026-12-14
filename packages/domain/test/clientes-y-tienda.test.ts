import type { Cliente, Ticket } from "@apurimeno/contracts";
import { describe, expect, it } from "vitest";
import {
  armarTicketCobro,
  cotizarIngreso,
  cotizarVenta,
  pagoSinVuelto,
  resumirClientesFrecuentes,
  resumirGananciaTienda,
  type Cotizacion,
} from "../src/index.js";
import { EFECTIVO, PARAMETROS, alquiler, contexto, en, habitacion, producto, turnoAbierto } from "./fixtures.js";

function cobro(origen: Ticket["origen"], cotizacion: Cotizacion, alquilerId: string | null): Ticket {
  return armarTicketCobro(
    {
      numero: 1,
      origen,
      turno: turnoAbierto(),
      alquilerId,
      habitacionReferenciaId: null,
      cotizacion,
      pagos: [pagoSinVuelto(EFECTIVO.id, cotizacion.total, null)],
      creadoPorId: "cajero-1",
    },
    contexto(en("14:00")),
  );
}

const cliente = (id: string, nombre: string): Cliente => ({ id, documento: null, nombre, veto: null }) as Cliente;
const ingreso = (precioBase: number) =>
  cotizarIngreso({ habitacion: habitacion({ precioBase }), clienteId: null, preciosEspeciales: [], parametros: PARAMETROS, horasAdicionalesAlIngreso: 0 });

describe("Decisión 40 · clientes frecuentes", () => {
  it("cuenta por cliente sin anónimos ni anulados, y ordena por alquileres y después por ingresos", () => {
    const clientes = [cliente("ana", "Ana"), cliente("luis", "Luis")];
    const alquileres = [
      alquiler({ id: "a1", clienteId: "luis" }),
      alquiler({ id: "a2", clienteId: "ana" }),
      alquiler({ id: "a3", clienteId: "ana", estado: "ANULADO" }),
      alquiler({ id: "a4", clienteId: null }),
    ];
    const tickets = [cobro("INGRESO_ALQUILER", ingreso(3000), "a1"), cobro("INGRESO_ALQUILER", ingreso(4000), "a2")];
    expect(resumirClientesFrecuentes(clientes, alquileres, tickets)).toEqual([
      { clienteId: "ana", documento: null, nombre: "Ana", alquileres: 1, ingresos: 4000 },
      { clienteId: "luis", documento: null, nombre: "Luis", alquileres: 1, ingresos: 3000 },
    ]);
    expect(resumirClientesFrecuentes(clientes, alquileres, tickets, 1)).toHaveLength(1);
  });
});

describe("Decisión 40 · ganancia de la tienda", () => {
  it("resta el costo redondeado al céntimo solo en los productos con costo", () => {
    const metro = producto({ id: "cable", unidad: "METRO", precioPublico: 500, costo: 333 });
    const sinCosto = producto({ id: "chicle", precioPublico: 100, costo: null });
    const t = cobro(
      "VENTA_TIENDA",
      cotizarVenta(
        [
          { producto: metro, cantidad: 2500 },
          { producto: sinCosto, cantidad: 1000 },
        ],
        false,
      ),
      null,
    );
    // 2.5 m × S/ 3.33 = S/ 8.325 → 833 céntimos.
    expect(resumirGananciaTienda([t], [metro, sinCosto])).toEqual({ venta: 1350, ventaConCosto: 1250, costo: 833, ganancia: 417 });
  });
});
