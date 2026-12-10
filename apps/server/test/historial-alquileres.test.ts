import { ClienteDeAlquilerRespuestaSchema, ClienteSchema, FilaHistorialAlquilerSchema, RUTAS, RegistrarIngresoRespuestaSchema } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { efectivo, prepararEntorno, ruta, type Entorno } from "./entorno.js";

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

const historial = async (query = "") => {
  const r = await e.llamar("GET", `${RUTAS.historialAlquileres}${query}`, admin);
  expect(r.statusCode).toBe(200);
  return FilaHistorialAlquilerSchema.array().parse(r.json());
};

async function ingreso(habitacionId: string, clienteId: string | null, clave: string) {
  const r = await e.llamar(
    "POST",
    RUTAS.registrarIngreso,
    cajero,
    { habitacionId, clienteId, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [efectivo(4000)] },
    clave,
  );
  return RegistrarIngresoRespuestaSchema.parse(r.json());
}

describe("Historial de alquileres con su cliente (decisión 32)", () => {
  it("el administrador ve quién alquiló qué habitación, también después de la salida, del más reciente al más antiguo", async () => {
    const ana = ClienteSchema.parse((await e.llamar("POST", RUTAS.clientes, cajero, { documento: "12345678", nombre: "Ana Quispe" })).json());
    const primero = await ingreso("hab-205", ana.id, "clave-hist-1");
    expect((await e.llamar("POST", ruta(RUTAS.registrarSalida, primero.alquiler.id), cajero, {})).statusCode).toBe(200);
    const limpieza = await e.login("limpieza");
    expect((await e.llamar("POST", ruta(RUTAS.marcarHabitacionLista, "hab-205"), limpieza, {})).statusCode).toBe(200);
    e.reloj.avanzarMinutos(60);
    const segundo = await ingreso("hab-205", null, "clave-hist-2");

    const filas = await historial();
    expect(filas.map((f) => f.alquiler.id)).toEqual([segundo.alquiler.id, primero.alquiler.id]);
    expect(filas[1]).toMatchObject({
      habitacionNumero: "205",
      cliente: ana,
      alquiler: { estado: "CERRADO" },
      tickets: [{ numero: primero.ticket.numero, tipo: "COBRO", estado: "EMITIDO", total: 4000 }],
      registradoPorNombre: "cajero",
    });
    expect(filas[0]?.cliente).toBeNull();

    expect((await historial(`?clienteId=${ana.id}`)).map((f) => f.alquiler.id)).toEqual([primero.alquiler.id]);
    expect(await historial("?habitacionId=hab-101")).toEqual([]);
    const desde = new Date(e.reloj.ahora.getTime() - 30 * 60_000).toISOString();
    expect((await historial(`?desde=${encodeURIComponent(desde)}`)).map((f) => f.alquiler.id)).toEqual([segundo.alquiler.id]);
  });

  it("el cajero ve quién ocupa la habitación solo mientras el alquiler está abierto", async () => {
    const ana = ClienteSchema.parse((await e.llamar("POST", RUTAS.clientes, cajero, { documento: "12345678", nombre: "Ana Quispe" })).json());
    const { alquiler } = await ingreso("hab-205", ana.id, "clave-hist-3");
    const consultar = () => e.llamar("GET", ruta(RUTAS.clienteDeAlquiler, alquiler.id), cajero);
    expect(ClienteDeAlquilerRespuestaSchema.parse((await consultar()).json())).toEqual({ cliente: ana });

    expect((await e.llamar("POST", ruta(RUTAS.registrarSalida, alquiler.id), cajero, {})).statusCode).toBe(200);
    expect((await consultar()).statusCode).toBe(404);

    const sinCliente = await ingreso("hab-206", null, "clave-hist-4");
    const r = await e.llamar("GET", ruta(RUTAS.clienteDeAlquiler, sinCliente.alquiler.id), cajero);
    expect(ClienteDeAlquilerRespuestaSchema.parse(r.json())).toEqual({ cliente: null });
  });

  it("el cajero no tiene historial (solo ve al cliente en el tablero mientras ocupa la habitación)", async () => {
    expect((await e.llamar("GET", RUTAS.historialAlquileres, cajero)).statusCode).toBe(403);
    expect((await e.llamar("GET", RUTAS.historialAlquileres, await e.login("limpieza"))).statusCode).toBe(403);
  });
});
