import { DeudaSchema, RUTAS, RegistrarIngresoSinCobrarRespuestaSchema, TicketSchema } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ID_CLIENTE, efectivo, prepararEntorno, ruta, type Entorno } from "./entorno.js";

let e: Entorno;
let cajero: string;
let admin: string;

beforeEach(async () => {
  e = await prepararEntorno();
  cajero = await e.login("cajero");
  admin = await e.login("admin");
  await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 0 });
});
afterEach(() => e.cerrar());

const entrada = { habitacionId: "hab-205", clienteId: ID_CLIENTE, horasAdicionalesAlIngreso: 0, ajuste: null };
const ingresar = (clave = "deuda-ingreso-1", cambios: object = {}) =>
  e.llamar("POST", RUTAS.registrarIngresoSinCobrar, cajero, { ...entrada, ...cambios }, clave);
const ingresado = async () => RegistrarIngresoSinCobrarRespuestaSchema.parse((await ingresar()).json());
const deudas = async () => DeudaSchema.array().parse((await e.llamar("GET", RUTAS.deudas, cajero)).json());
const cobrar = (id: string, clave = "deuda-cobro-1", monto = 4000) =>
  e.llamar("POST", ruta(RUTAS.cobrarDeuda, id), cajero, { pagos: [efectivo(monto)] }, clave);
const salir = (alquilerId: string, cuerpo: object = {}) => e.llamar("POST", ruta(RUTAS.registrarSalida, alquilerId), cajero, cuerpo);

describe("Ingreso sin cobrar (decisión 44)", () => {
  it("ocupa la habitación, deja la deuda con su cajero y su cliente, y no emite ticket ni imprime", async () => {
    const r = await ingresar();
    expect(r.statusCode).toBe(201);
    const { deuda, habitacion } = RegistrarIngresoSinCobrarRespuestaSchema.parse(r.json());
    expect(habitacion.estado).toBe("OCUPADA");
    expect(deuda).toMatchObject({ monto: 4000, habitacionNumero: "205", registradaPorNombre: "cajero", alquilerAbierto: true, cliente: { id: ID_CLIENTE } });
    expect(await deudas()).toEqual([deuda]);
    expect(await e.prisma.ticket.count()).toBe(0);
    expect(await e.prisma.trabajoImpresion.count()).toBe(0);
    expect(await e.prisma.registroAuditoria.findFirstOrThrow({ where: { accion: "DEUDA_REGISTRADA" } })).toMatchObject({ usuarioId: "usuario-cajero" });
  });

  it("repetir la solicitud no crea otra deuda, ni dos a la vez", async () => {
    const [a, b] = await Promise.all([ingresar(), ingresar()]);
    const c = await ingresar();
    expect([a, b].map((r) => r.statusCode).sort()).toEqual([200, 201]);
    expect(c.statusCode).toBe(200);
    expect(c.json()).toEqual(a.json());
    expect(await e.prisma.deudaAlquiler.count()).toBe(1);
  });

  it("exige cliente, turno abierto y que no esté vetado", async () => {
    expect((await ingresar("deuda-x-1", { clienteId: null })).json()).toMatchObject({ codigo: "CLIENT_REQUIRED" });
    expect((await ingresar("deuda-x-2", { clienteId: "no-existe" })).statusCode).toBe(404);
    expect((await e.llamar("POST", RUTAS.registrarIngresoSinCobrar, admin, entrada, "deuda-x-3")).json()).toMatchObject({ codigo: "SHIFT_NOT_OPEN" });
    await e.llamar("PUT", ruta(RUTAS.vetoCliente, ID_CLIENTE), admin, { vetado: true, motivo: "No pagó" });
    expect((await ingresar("deuda-x-4")).json()).toMatchObject({ codigo: "CLIENT_BANNED" });
    expect(await e.prisma.alquiler.count()).toBe(0);
  });
});

describe("Cobro de la deuda (decisión 44)", () => {
  it("emite el ticket del ingreso en el turno de quien cobra, lo imprime y entra al arqueo", async () => {
    const { deuda, alquiler } = await ingresado();
    const r = await cobrar(deuda.id);
    expect(r.statusCode).toBe(201);
    const ticket = TicketSchema.parse(r.json());
    expect(ticket).toMatchObject({ origen: "INGRESO_ALQUILER", alquilerId: alquiler.id, total: 4000 });
    expect(await deudas()).toEqual([]);
    expect(await e.prisma.trabajoImpresion.count({ where: { ticketId: ticket.id } })).toBe(1);
    // Arqueo: con los 40 soles contados, cierra sin diferencia y sin comentario.
    expect((await e.llamar("POST", RUTAS.cerrarTurno, cajero, { efectivoContado: 4000, comentario: null })).statusCode).toBe(200);
    expect(await e.prisma.registroAuditoria.count({ where: { accion: "DEUDA_COBRADA" } })).toBe(1);
  });

  it("reintentar no cobra dos veces, y otra clave tampoco", async () => {
    const { deuda } = await ingresado();
    const a = await cobrar(deuda.id);
    const b = await cobrar(deuda.id);
    expect(b.statusCode).toBe(200);
    expect(b.json()).toEqual(a.json());
    expect((await cobrar(deuda.id, "deuda-cobro-2")).json()).toMatchObject({ codigo: "INVALID_STATE_TRANSITION" });
    expect(await e.prisma.ticket.count()).toBe(1);
  });

  it("con un pago menor no cobra y la deuda sigue", async () => {
    const { deuda } = await ingresado();
    expect((await cobrar(deuda.id, "deuda-cobro-3", 1000)).statusCode).toBe(422);
    expect(await deudas()).toHaveLength(1);
  });

  it("cobrada, la salida ya no pide motivo", async () => {
    const { deuda, alquiler } = await ingresado();
    await cobrar(deuda.id);
    expect((await salir(alquiler.id)).statusCode).toBe(200);
  });
});

describe("Salida sin pagar (decisión 44)", () => {
  it("exige motivo, y la deuda queda a nombre del cliente y se puede cobrar después", async () => {
    const { deuda, alquiler } = await ingresado();
    expect((await salir(alquiler.id)).json()).toMatchObject({ codigo: "REASON_REQUIRED", mensaje: expect.stringContaining("40.00") });
    expect((await salir(alquiler.id, { motivoDeuda: "La pareja no llegó" })).statusCode).toBe(200);
    expect(await deudas()).toMatchObject([{ id: deuda.id, alquilerAbierto: false, motivoSalida: "La pareja no llegó" }]);
    expect(await e.prisma.registroAuditoria.findFirstOrThrow({ where: { accion: "SALIDA_REGISTRADA" } })).toMatchObject({ motivo: "La pareja no llegó" });
    expect((await cobrar(deuda.id)).statusCode).toBe(201);
    expect(await deudas()).toEqual([]);
  });

  it("en sobretiempo, el motivo de la salida sin pago también explica la deuda", async () => {
    const { alquiler } = await ingresado();
    e.reloj.avanzarMinutos(9 * 60);
    cajero = await e.login("cajero");
    const r = await e.llamar("POST", ruta(RUTAS.registrarSalidaSinPago, alquiler.id), cajero, { motivo: "Se fue sin avisar" });
    expect(r.statusCode).toBe(200);
    expect(await deudas()).toMatchObject([{ motivoSalida: "Se fue sin avisar", alquilerAbierto: false }]);
  });
});

describe("Anular la deuda (decisión 44)", () => {
  const anular = (id: string, motivo: string, token = admin) => e.llamar("POST", ruta(RUTAS.anularDeuda, id), token, { motivo });

  it("solo el administrador, con motivo, y no se puede cobrar después", async () => {
    const { deuda } = await ingresado();
    expect((await anular(deuda.id, "x", cajero)).statusCode).toBe(403);
    expect((await anular(deuda.id, " ")).json()).toMatchObject({ codigo: "REASON_REQUIRED" });
    expect((await anular(deuda.id, "No volvió")).statusCode).toBe(204);
    expect(await deudas()).toEqual([]);
    expect((await cobrar(deuda.id)).json()).toMatchObject({ codigo: "INVALID_STATE_TRANSITION" });
    expect(await e.prisma.registroAuditoria.findFirstOrThrow({ where: { accion: "DEUDA_ANULADA" } })).toMatchObject({ motivo: "No volvió" });
  });
});
