import { ClienteSchema, RUTAS } from "@apurimeno/contracts";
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
  clienteId = ClienteSchema.parse((await e.llamar("POST", RUTAS.clientes, cajero, { documento: "12345678", nombre: "Ana Quispe" })).json()).id;
});
afterEach(() => e.cerrar());

const eliminar = (cuerpo: unknown, token = admin, id = clienteId) => e.llamar("DELETE", ruta(RUTAS.cliente, id), token, cuerpo);

describe("Eliminar un cliente (decisión 36)", () => {
  it("elimina al cliente y sus precios especiales, y lo audita con lo que se borró", async () => {
    await e.llamar("POST", ruta(RUTAS.preciosEspecialesCliente, clienteId), admin, { habitacionId: "hab-205", precio: 3000 });
    const r = await eliminar({ motivo: "Registrado para probar" });
    expect(r.statusCode).toBe(204);
    expect(await e.prisma.cliente.count({ where: { id: clienteId } })).toBe(0);
    expect(await e.prisma.precioEspecialCliente.count({ where: { clienteId } })).toBe(0);
    const registro = await e.prisma.registroAuditoria.findFirstOrThrow({ where: { accion: "CLIENTE_ELIMINADO" } });
    expect(registro).toMatchObject({ entidadId: clienteId, motivo: "Registrado para probar", usuarioId: "usuario-admin" });
    expect(registro.valorPrevio).toMatchObject({ cliente: { documento: "12345678" }, preciosEspeciales: [{ precio: 3000 }] });
    expect((await eliminar({ motivo: "otra vez" })).statusCode).toBe(404);
  });

  it("exige motivo y el permiso; el cajero no puede eliminar", async () => {
    expect((await eliminar({ motivo: "  " })).json()).toMatchObject({ codigo: "REASON_REQUIRED" });
    expect((await eliminar({})).statusCode).toBe(400);
    expect((await eliminar({ motivo: "x" }, cajero)).statusCode).toBe(403);
    expect(await e.prisma.cliente.count({ where: { id: clienteId } })).toBe(1);
  });

  it("un cliente con alquileres no se elimina", async () => {
    await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 0 });
    const ingreso = await e.llamar(
      "POST",
      RUTAS.registrarIngreso,
      cajero,
      { habitacionId: "hab-205", clienteId, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [efectivo(4000)] },
      "ingreso-1",
    );
    expect(ingreso.statusCode).toBe(201);
    expect((await eliminar({ motivo: "Probar" })).json()).toMatchObject({ codigo: "CLIENT_HAS_RENTALS" });
    expect(await e.prisma.cliente.count({ where: { id: clienteId } })).toBe(1);
    expect(await e.prisma.registroAuditoria.count({ where: { accion: "CLIENTE_ELIMINADO" } })).toBe(0);
  });
});
