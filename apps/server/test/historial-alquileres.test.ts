import {
  ClienteDeAlquilerRespuestaSchema,
  ClienteSchema,
  DetalleAlquilerSchema,
  FilaHistorialAlquilerSchema,
  RUTAS,
  RegistrarIngresoRespuestaSchema,
} from "@apurimeno/contracts";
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

const historial = async (query = "") => {
  const r = await e.llamar("GET", `${RUTAS.historialAlquileres}${query}`, admin);
  expect(r.statusCode).toBe(200);
  return FilaHistorialAlquilerSchema.array().parse(r.json());
};

/** `clienteId: null` deja el alquiler como los anteriores a la decisión 43, que no exigían cliente. */
async function ingreso(habitacionId: string, clienteId: string | null, clave: string) {
  const r = await e.llamar(
    "POST",
    RUTAS.registrarIngreso,
    cajero,
    { habitacionId, clienteId: clienteId ?? ID_CLIENTE, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [efectivo(4000)] },
    clave,
  );
  const registrado = RegistrarIngresoRespuestaSchema.parse(r.json());
  if (clienteId === null) await e.prisma.alquiler.update({ where: { id: registrado.alquiler.id }, data: { clienteId: null } });
  return registrado;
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

describe("Detalle de un alquiler (decisión 34)", () => {
  it("trae la estancia, el cliente, las horas adicionales y los tickets completos, con los nombres que aparecen", async () => {
    const ana = ClienteSchema.parse((await e.llamar("POST", RUTAS.clientes, cajero, { documento: "12345678", nombre: "Ana Quispe" })).json());
    const { alquiler, ticket } = await ingreso("hab-205", ana.id, "clave-detalle-1");
    e.reloj.avanzarMinutos(30);
    const hora = await e.llamar("POST", ruta(RUTAS.registrarHoraAdicional, alquiler.id), cajero, { ajuste: null, pagos: [efectivo(800)] }, "clave-detalle-2");
    expect(hora.statusCode).toBe(201);
    expect((await e.llamar("POST", ruta(RUTAS.registrarSalida, alquiler.id), cajero, {})).statusCode).toBe(200);

    const r = await e.llamar("GET", ruta(RUTAS.detalleAlquiler, alquiler.id), admin);
    expect(r.statusCode).toBe(200);
    const detalle = DetalleAlquilerSchema.parse(r.json());
    expect(detalle).toMatchObject({
      habitacionNumero: "205",
      cliente: ana,
      registradoPorNombre: "cajero",
      alquiler: { id: alquiler.id, estado: "CERRADO", cerradoPorId: "usuario-cajero" },
      nombresUsuario: { "usuario-cajero": "cajero" },
      nombresMetodoPago: { "metodo-efectivo": expect.any(String) },
    });
    expect(detalle.horasAdicionales).toHaveLength(1);
    expect(detalle.tickets.map((t) => [t.numero, t.origen, t.total])).toEqual([
      [ticket.numero, "INGRESO_ALQUILER", 4000],
      [ticket.numero + 1, "HORA_ADICIONAL", 800],
    ]);
    expect(detalle.tickets[0]?.lineas.length).toBeGreaterThan(0);
    expect(detalle.tickets[0]?.pagos[0]).toMatchObject({ metodoPagoId: "metodo-efectivo", monto: 4000 });
  });

  it("un alquiler que no existe responde 404, y el cajero y limpieza no lo ven", async () => {
    expect((await e.llamar("GET", ruta(RUTAS.detalleAlquiler, "no-existe"), admin)).statusCode).toBe(404);
    const { alquiler } = await ingreso("hab-205", null, "clave-detalle-3");
    expect((await e.llamar("GET", ruta(RUTAS.detalleAlquiler, alquiler.id), cajero)).statusCode).toBe(403);
    expect((await e.llamar("GET", ruta(RUTAS.detalleAlquiler, alquiler.id), await e.login("limpieza"))).statusCode).toBe(403);
    const sinCliente = DetalleAlquilerSchema.parse((await e.llamar("GET", ruta(RUTAS.detalleAlquiler, alquiler.id), admin)).json());
    expect(sinCliente).toMatchObject({ cliente: null, horasAdicionales: [], alquiler: { estado: "ABIERTO", cerradoPorId: null } });
  });
});
