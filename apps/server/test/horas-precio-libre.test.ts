import { AnularTicketRespuestaSchema, RUTAS, RegistrarHoraAdicionalRespuestaSchema, RegistrarIngresoRespuestaSchema } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { efectivo, prepararEntorno, ruta, yape, type Entorno } from "./entorno.js";

// Decisión 39 de contracts: precio libre en las horas adicionales y varias horas de una vez.
let e: Entorno;
let cajero: string;
let admin: string;

beforeEach(async () => {
  e = await prepararEntorno();
  cajero = await e.login("cajero");
  admin = await e.login("admin");
  await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 0 });
  await e.llamar("POST", RUTAS.abrirTurno, admin, { efectivoInicial: 0 });
});
afterEach(() => e.cerrar());

const ingreso = (cuerpo: Record<string, unknown>, clave = "clave-ingreso-1") =>
  e.llamar(
    "POST",
    RUTAS.registrarIngreso,
    cajero,
    { habitacionId: "hab-205", clienteId: null, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [efectivo(4000)], ...cuerpo },
    clave,
  );

describe("Precio libre de las horas al ingresar", () => {
  it("2 horas (S/ 56.00) se cobran a S/ 40.00 sin motivo; la habitación no baja de S/ 40.00", async () => {
    const bajo = await ingreso({ horasAdicionalesAlIngreso: 2, ajuste: { montoAjustado: 3900, motivo: "" }, pagos: [efectivo(3900)] });
    expect(bajo.statusCode).toBe(422);
    expect(bajo.json()).toMatchObject({ codigo: "ADJUSTMENT_BELOW_MINIMUM" });

    const r = await ingreso({ horasAdicionalesAlIngreso: 2, ajuste: { montoAjustado: 4000, motivo: "" } }, "clave-ingreso-2");
    expect(r.statusCode).toBe(201);
    const { ticket, alquiler } = RegistrarIngresoRespuestaSchema.parse(r.json());
    expect(ticket.total).toBe(4000);
    expect(ticket.ajustePuntual).toEqual({ montoOriginal: 5600, montoAjustado: 4000, motivo: null });
    expect(ticket.lineas.at(-1)).toMatchObject({ tipo: "AJUSTE_PUNTUAL", importe: -1600 });
    expect(alquiler.salidaProgramadaEn).toBe("2026-09-24T00:00:00.000Z");
    expect(await e.prisma.registroAuditoria.findFirst({ where: { accion: "AJUSTE_PUNTUAL_APLICADO" } })).toMatchObject({ motivo: null });
  });
});

describe("Varias horas adicionales en una habitación ocupada", () => {
  it("cotiza y cobra 3 horas por S/ 15.00; anularlo devuelve la salida a las 22:00", async () => {
    const { alquiler } = RegistrarIngresoRespuestaSchema.parse((await ingreso({})).json());
    e.reloj.avanzarMinutos(4 * 60); // 18:00, antes de vencer.

    const cot = await e.llamar("GET", `${ruta(RUTAS.cotizarHoraAdicional, alquiler.id)}?horas=3`, cajero);
    expect(cot.statusCode).toBe(200);
    expect(cot.json()).toMatchObject({ tipo: "EXTENSION_ANTICIPADA", salidaNueva: "2026-09-24T01:00:00.000Z", cotizacion: { total: 2400 } });

    const r = await e.llamar(
      "POST",
      ruta(RUTAS.registrarHoraAdicional, alquiler.id),
      cajero,
      { horas: 3, ajuste: { montoAjustado: 1500, motivo: "cliente frecuente" }, pagos: [yape(1500)] },
      "clave-horas-1",
    );
    expect(r.statusCode).toBe(201);
    const pagada = RegistrarHoraAdicionalRespuestaSchema.parse(r.json());
    expect(pagada.alquiler.salidaProgramadaEn).toBe("2026-09-24T01:00:00.000Z");
    expect(pagada.ticket).toMatchObject({ total: 1500, ajustePuntual: { montoOriginal: 2400, motivo: "cliente frecuente" } });
    expect(pagada.ticket.lineas[0]).toMatchObject({ descripcion: "Horas adicionales", cantidad: 3000 });

    const anulada = await e.llamar(
      "POST",
      ruta(RUTAS.anularTicket, pagada.ticket.id),
      admin,
      { motivo: "error de horas", codigoAutorizacion: null },
      "clave-anula-1",
    );
    expect(anulada.statusCode).toBe(201);
    expect(AnularTicketRespuestaSchema.parse(anulada.json()).compensatorio.total).toBe(-1500);
    const despues = await e.prisma.alquiler.findUniqueOrThrow({ where: { id: alquiler.id } });
    expect(despues.salidaProgramadaEn.toISOString()).toBe("2026-09-23T22:00:00.000Z");
  });

  it("sin `horas` cobra una, como los POS anteriores; 0 horas o más de 24 se rechazan", async () => {
    const { alquiler } = RegistrarIngresoRespuestaSchema.parse((await ingreso({})).json());
    const una = await e.llamar("POST", ruta(RUTAS.registrarHoraAdicional, alquiler.id), cajero, { ajuste: null, pagos: [yape(800)] }, "clave-horas-2");
    expect(RegistrarHoraAdicionalRespuestaSchema.parse(una.json()).alquiler.salidaProgramadaEn).toBe("2026-09-23T23:00:00.000Z");
    expect((await e.llamar("GET", `${ruta(RUTAS.cotizarHoraAdicional, alquiler.id)}?horas=0`, cajero)).statusCode).toBe(400);
    const muchas = await e.llamar("POST", ruta(RUTAS.registrarHoraAdicional, alquiler.id), cajero, { horas: 25, ajuste: null, pagos: [yape(800)] }, "clave-horas-3");
    expect(muchas.statusCode).toBe(400);
  });
});
