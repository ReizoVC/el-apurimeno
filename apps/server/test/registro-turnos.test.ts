import {
  AnularTicketRespuestaSchema,
  RUTAS,
  RegistrarIngresoRespuestaSchema,
  RegistroTurnoSchema,
  ReporteTurnosSchema,
} from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ID_CLIENTE, efectivo, prepararEntorno, ruta, type Entorno } from "./entorno.js";

// Decisión 47. El entorno empieza el 23/09/2026 a las 09:00 de Lima.
let e: Entorno;
let cajero: string;
let admin: string;

beforeEach(async () => {
  e = await prepararEntorno();
  cajero = await e.login("cajero");
  admin = await e.login("admin");
  await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 5000 });
});
afterEach(() => e.cerrar());

const DIA_23 = "desde=2026-09-23T05:00:00.000Z&hasta=2026-09-24T05:00:00.000Z";
const DIA_24 = "desde=2026-09-24T05:00:00.000Z&hasta=2026-09-25T05:00:00.000Z";
const turnos = async (periodo = DIA_23) =>
  ReporteTurnosSchema.parse((await e.llamar("GET", `${RUTAS.reporteTurnos}?${periodo}`, admin)).json());
const registro = async (id: string, token = admin) => RegistroTurnoSchema.parse((await e.llamar("GET", ruta(RUTAS.registroTurno, id), token)).json());
const ingreso = async (habitacionId: string, clave: string) =>
  RegistrarIngresoRespuestaSchema.parse(
    (
      await e.llamar(
        "POST",
        RUTAS.registrarIngreso,
        cajero,
        { habitacionId, clienteId: ID_CLIENTE, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [efectivo(4000)] },
        clave,
      )
    ).json(),
  );

describe("Turnos del Dashboard (decisión 47)", () => {
  it("cuenta lo cobrado y los ingresos sin pagar, y el cierre solo sale con la caja cerrada", async () => {
    await ingreso("hab-205", "turnos-1");
    const sinPagar = { habitacionId: "hab-105", clienteId: ID_CLIENTE, horasAdicionalesAlIngreso: 0, ajuste: null };
    expect((await e.llamar("POST", RUTAS.registrarIngresoSinCobrar, cajero, sinPagar, "turnos-2")).statusCode).toBe(201);

    const [abierto] = await turnos();
    expect(abierto).toMatchObject({ cajeroNombre: "cajero", cerradoPorNombre: null, vendido: 4000, habitaciones: 2, productos: 0, anulaciones: 0 });
    const id = abierto?.turno.id ?? "";
    const antes = await registro(id);
    expect(antes.cierre).toBeNull();
    expect(antes.resumen.turno.efectivoEsperado).toBeNull();
    expect(antes.tickets).toHaveLength(1);
    expect(antes.sinCobrar).toMatchObject([{ estado: "PENDIENTE", monto: 4000 }]);
    expect(antes.alquileres[antes.sinCobrar[0]?.alquilerId ?? ""]?.habitacionNumero).toBe("105");

    await e.llamar("POST", RUTAS.cerrarTurno, cajero, { efectivoContado: 8000, comentario: "di mal un vuelto" });
    const despues = await registro(id);
    expect(despues.resumen.turno).toMatchObject({ estado: "CERRADO", diferencia: -1000, comentarioCierre: "di mal un vuelto" });
    expect(despues.cierre).toMatchObject({ porMetodoPago: [{ cobrado: 4000, devuelto: 0 }], anulaciones: 0 });
  });

  it("un cobro anulado en otro turno baja lo vendido del primero y la devolución sale en el segundo", async () => {
    const { ticket } = await ingreso("hab-205", "turnos-3");
    await e.llamar("POST", RUTAS.cerrarTurno, cajero, { efectivoContado: 9000, comentario: null });
    await e.llamar("POST", RUTAS.abrirTurno, admin, { efectivoInicial: 5000 });
    const anulado = await e.llamar("POST", ruta(RUTAS.anularTicket, ticket.id), admin, { motivo: "duplicado", codigoAutorizacion: null }, "turnos-4");
    const { compensatorio } = AnularTicketRespuestaSchema.parse(anulado.json());

    const filas = await turnos();
    const primero = filas.find((f) => f.cajeroNombre === "cajero");
    const segundo = filas.find((f) => f.cajeroNombre === "admin");
    expect(primero).toMatchObject({ vendido: 0, habitaciones: 0, anulaciones: 0, turno: { diferencia: 0 } });
    expect(segundo).toMatchObject({ vendido: 0, anulaciones: 1 });
    expect((await registro(primero?.turno.id ?? "")).anulacionesPosteriores.map((t) => t.id)).toEqual([compensatorio.id]);
    expect((await registro(segundo?.turno.id ?? "")).tickets.map((t) => t.id)).toEqual([compensatorio.id]);
  });

  it("va en el día en que se abrió; si sigue abierto, también sale en los siguientes", async () => {
    expect(await turnos(DIA_24)).toHaveLength(1);
    e.reloj.avanzarMinutos(20 * 60);
    cajero = await e.login("cajero");
    admin = await e.login("admin");
    expect((await e.llamar("POST", RUTAS.cerrarTurno, cajero, { efectivoContado: 5000, comentario: null })).statusCode).toBe(200);
    expect(await turnos(DIA_24)).toEqual([]);
    expect(await turnos(DIA_23)).toHaveLength(1);
  });

  it("exige reports.view, y sin el permiso de clientes no muestra sus nombres", async () => {
    await ingreso("hab-205", "turnos-5");
    const id = (await turnos())[0]?.turno.id ?? "";
    expect((await e.llamar("GET", `${RUTAS.reporteTurnos}?${DIA_23}`, cajero)).statusCode).toBe(403);
    expect((await e.llamar("GET", ruta(RUTAS.registroTurno, id), cajero)).statusCode).toBe(403);
    expect((await e.llamar("GET", ruta(RUTAS.registroTurno, "no-existe"), admin)).statusCode).toBe(404);

    await e.crearRango("rango-reportes", ["dashboard.access", "reports.view"]);
    await e.crearUsuario("contador", ["rango-reportes"]);
    const nombres = (r: Awaited<ReturnType<typeof registro>>) => Object.values(r.alquileres).map((a) => a.clienteNombre);
    expect(nombres(await registro(id, await e.login("contador")))).toEqual([null]);
    expect(nombres(await registro(id))).not.toContain(null);
  });
});
