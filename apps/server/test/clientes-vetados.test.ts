import { ClienteSchema, GenerarCodigoAutorizacionRespuestaSchema, RUTAS, type OperacionAutorizable } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { efectivo, prepararEntorno, ruta, type Entorno } from "./entorno.js";

let e: Entorno;
let cajero: string;
let admin: string;
let clienteId: string;

beforeEach(async () => {
  e = await prepararEntorno();
  cajero = await e.login("cajero");
  admin = await e.login("admin");
  await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 0 });
  clienteId = ClienteSchema.parse((await e.llamar("POST", RUTAS.clientes, cajero, { documento: "12345678", nombre: "Ana Quispe" })).json()).id;
});
afterEach(() => e.cerrar());

const veto = (cuerpo: unknown, token = admin) => e.llamar("PUT", ruta(RUTAS.vetoCliente, clienteId), token, cuerpo);
const codigo = async (operacion: OperacionAutorizable) =>
  GenerarCodigoAutorizacionRespuestaSchema.parse((await e.llamar("POST", RUTAS.generarCodigoAutorizacion, admin, { operacion })).json()).codigo;
const ingreso = (clave: string, codigoAutorizacion?: string | null, habitacionId = "hab-205") =>
  e.llamar(
    "POST",
    RUTAS.registrarIngreso,
    cajero,
    { habitacionId, clienteId, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [efectivo(4000)], ...(codigoAutorizacion === undefined ? {} : { codigoAutorizacion }) },
    clave,
  );

describe("Vetar y quitar el veto (decisión 35)", () => {
  it("vetar guarda el motivo y lo audita; el cajero lo ve al buscar al cliente", async () => {
    const r = await veto({ vetado: true, motivo: "Rompió la TV" });
    expect(r.statusCode).toBe(200);
    expect(ClienteSchema.parse(r.json()).veto).toMatchObject({ motivo: "Rompió la TV", vetadoPorId: "usuario-admin" });
    expect(await e.prisma.registroAuditoria.findFirstOrThrow({ where: { accion: "CLIENTE_VETADO" } })).toMatchObject({ entidadId: clienteId, motivo: "Rompió la TV" });
    const buscado = ClienteSchema.array().parse((await e.llamar("GET", `${RUTAS.clientes}?q=12345678`, cajero)).json());
    expect(buscado[0]?.veto?.motivo).toBe("Rompió la TV");
  });

  it("sin motivo no se veta ni se quita; el cajero no puede vetar", async () => {
    expect((await veto({ vetado: true, motivo: "  " })).json()).toMatchObject({ codigo: "REASON_REQUIRED" });
    expect((await veto({ vetado: true, motivo: "Rompió la TV" }, cajero)).statusCode).toBe(403);
    expect((await veto({ vetado: false, motivo: "x" })).json()).toMatchObject({ codigo: "INVALID_STATE_TRANSITION" });
    await veto({ vetado: true, motivo: "Rompió la TV" });
    expect((await veto({ vetado: false, motivo: "" })).json()).toMatchObject({ codigo: "REASON_REQUIRED" });
    const r = await veto({ vetado: false, motivo: "Pagó el daño" });
    expect(ClienteSchema.parse(r.json()).veto).toBeNull();
    expect(await e.prisma.registroAuditoria.findFirstOrThrow({ where: { accion: "CLIENTE_VETO_RETIRADO" } })).toMatchObject({ motivo: "Pagó el daño" });
  });

  it("editar los datos de un cliente vetado no le quita el veto", async () => {
    await veto({ vetado: true, motivo: "Rompió la TV" });
    const r = await e.llamar("PUT", ruta(RUTAS.cliente, clienteId), admin, { documento: "12345678", nombre: "Ana María Quispe" });
    expect(ClienteSchema.parse(r.json()).veto?.motivo).toBe("Rompió la TV");
  });
});

describe("Ingreso de un cliente vetado (decisión 35)", () => {
  beforeEach(async () => {
    await veto({ vetado: true, motivo: "Rompió la TV" });
  });

  it("sin código se rechaza con el motivo y la habitación sigue libre", async () => {
    const r = await ingreso("clave-veto-1");
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ codigo: "CLIENT_BANNED", mensaje: expect.stringContaining("Rompió la TV") });
    expect((await e.prisma.habitacion.findUniqueOrThrow({ where: { id: "hab-205" } })).estado).toBe("LIBRE");
    expect(await e.prisma.ticket.count()).toBe(0);
  });

  it("un código incorrecto o de otra operación no sirve", async () => {
    expect((await ingreso("clave-veto-2", "000000")).json()).toMatchObject({ codigo: "AUTH_CODE_INVALID" });
    expect((await ingreso("clave-veto-3", await codigo("ANULAR_TICKET"))).json()).toMatchObject({ codigo: "AUTH_CODE_INVALID" });
    expect(await e.prisma.ticket.count()).toBe(0);
  });

  it("con el código entra, el código queda usado con su ticket y no sirve otra vez", async () => {
    const valor = await codigo("INGRESO_CLIENTE_VETADO");
    const r = await ingreso("clave-veto-4", valor);
    expect(r.statusCode).toBe(201);
    const { ticket, alquiler } = r.json() as { ticket: { id: string }; alquiler: { id: string } };
    expect(await e.prisma.codigoAutorizacion.findFirstOrThrow({ where: { operacion: "INGRESO_CLIENTE_VETADO" } })).toMatchObject({
      usadoPorId: "usuario-cajero",
      ticketId: ticket.id,
    });
    expect(await e.prisma.registroAuditoria.findFirstOrThrow({ where: { accion: "INGRESO_CLIENTE_VETADO_AUTORIZADO" } })).toMatchObject({
      entidadId: alquiler.id,
    });
    expect((await ingreso("clave-veto-5", valor, "hab-206")).json()).toMatchObject({ codigo: "AUTH_CODE_INVALID" });
  });

  it("sin veto vuelve a entrar sin código", async () => {
    await veto({ vetado: false, motivo: "Pagó el daño" });
    expect((await ingreso("clave-veto-6")).statusCode).toBe(201);
  });
});
