import { EstadisticasSchema, RUTAS } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ID_CLIENTE, efectivo, prepararEntorno, yape, type Entorno } from "./entorno.js";

// Decisión 49. El entorno empieza el miércoles 23/09/2026 a las 09:00 de Lima.
let e: Entorno;
let cajero: string;
let admin: string;

const entrar = async () => {
  cajero = await e.login("cajero");
  admin = await e.login("admin");
};
beforeEach(async () => {
  e = await prepararEntorno();
  await entrar();
});
afterEach(() => e.cerrar());

const SETIEMBRE = "desde=2026-09-01T05:00:00.000Z&hasta=2026-10-01T05:00:00.000Z";
const estadisticas = async (consulta = SETIEMBRE) =>
  EstadisticasSchema.parse((await e.llamar("GET", `${RUTAS.estadisticas}?${consulta}`, admin)).json());
const ingreso = async (habitacionId: string, pago: unknown, clave: string) => {
  const cuerpo = { habitacionId, clienteId: ID_CLIENTE, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [pago] };
  expect((await e.llamar("POST", RUTAS.registrarIngreso, cajero, cuerpo, clave)).statusCode).toBe(201);
};

describe("Estadísticas (decisión 49)", () => {
  it("cuenta solo días terminados, desde el primer turno", async () => {
    expect(await estadisticas()).toMatchObject({ primerDia: null, desde: null, total: 0, porHabitacion: [] });

    await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 5000 });
    await ingreso("hab-205", efectivo(4000), "estad-0001");
    // El 23 todavía no termina.
    expect(await estadisticas()).toMatchObject({ primerDia: "2026-09-23", desde: null, hasta: null, total: 0 });
    await e.llamar("POST", RUTAS.cerrarTurno, cajero, { efectivoContado: 9000, comentario: null });

    e.reloj.avanzarMinutos(48 * 60);
    await entrar();
    await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 5000 });
    await ingreso("hab-105", yape(4000), "estad-0002");

    const r = await estadisticas();
    // El 25 (hoy) no entra; el 24, sin ventas, sí.
    expect(r).toMatchObject({ desde: "2026-09-23", hasta: "2026-09-24", total: 4000, habitaciones: 4000, tienda: 0, entradasPorDia: 0.5 });
    expect(r.porDia).toEqual([
      { dia: "2026-09-23", total: 4000 },
      { dia: "2026-09-24", total: 0 },
    ]);
    expect(r.porDiaSemana).toEqual([null, null, 4000, 0, null, null, null]);
    expect(r.mejorDia).toEqual({ dia: "2026-09-23", total: 4000 });
    expect(r.porCajero).toEqual([{ nombre: "cajero", turnos: 1, promedio: 4000 }]);
    expect(r.porMetodoPago).toEqual([{ nombre: "Efectivo", total: 4000 }]);
    expect(r.porHabitacion[0]).toMatchObject({ numero: "205", alquileres: 1, ingresos: 4000 });
  });

  it("exige reports.view y un periodo de hasta un año", async () => {
    expect((await e.llamar("GET", `${RUTAS.estadisticas}?${SETIEMBRE}`, cajero)).statusCode).toBe(403);
    const largo = "desde=2020-09-01T05:00:00.000Z&hasta=2026-10-01T05:00:00.000Z";
    expect((await e.llamar("GET", `${RUTAS.estadisticas}?${largo}`, admin)).statusCode).toBe(400);
  });
});
