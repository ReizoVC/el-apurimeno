import { ClienteSchema, ProductoSchema, RUTAS, RegistrarIngresoRespuestaSchema, ReporteClientesYTiendaSchema } from "@apurimeno/contracts";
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

const periodo = `?desde=2026-09-23T00:00:00.000Z&hasta=2026-09-25T00:00:00.000Z`;

async function reporte(token: string) {
  const r = await e.llamar("GET", `${RUTAS.reporteClientesYTienda}${periodo}`, token);
  expect(r.statusCode).toBe(200);
  return ReporteClientesYTiendaSchema.parse(r.json());
}

/** `clienteId: null` deja el alquiler como los anteriores a la decisión 43, que no exigían cliente. */
async function ingreso(habitacionId: string, clienteId: string | null, monto: number, clave: string) {
  const r = await e.llamar(
    "POST",
    RUTAS.registrarIngreso,
    cajero,
    { habitacionId, clienteId: clienteId ?? ID_CLIENTE, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [efectivo(monto)] },
    clave,
  );
  expect(r.statusCode).toBe(201);
  const registrado = RegistrarIngresoRespuestaSchema.parse(r.json());
  if (clienteId === null) await e.prisma.alquiler.update({ where: { id: registrado.alquiler.id }, data: { clienteId: null } });
  return registrado;
}

async function producto(nombre: string, codigoBarras: string, costo: number | null) {
  const categoriaId = (await e.prisma.categoriaProducto.findFirst())?.id
    ?? (await e.llamar("POST", RUTAS.categoriasProducto, admin, { nombre: "Bebidas" }), (await e.prisma.categoriaProducto.findFirstOrThrow()).id);
  const r = await e.llamar("POST", RUTAS.productos, admin, {
    categoriaId,
    nombre,
    sku: null,
    codigoBarras,
    unidad: "UNIDAD",
    precioHuesped: 300,
    precioPublico: 350,
    costo,
    controlaStock: false,
    stockMinimo: null,
    stockOptimo: null,
    activo: true,
  });
  expect(r.statusCode, r.body).toBe(201);
  return ProductoSchema.parse(r.json()).id;
}

describe("Clientes frecuentes y ganancia de la tienda (decisión 40)", () => {
  it("cuenta los alquileres por cliente, sin los anónimos ni los anulados, de más a menos", async () => {
    const ana = ClienteSchema.parse((await e.llamar("POST", RUTAS.clientes, cajero, { documento: "12345678", nombre: "Ana Quispe" })).json());
    const luis = ClienteSchema.parse((await e.llamar("POST", RUTAS.clientes, cajero, { documento: null, nombre: "Luis Rojas" })).json());
    const primero = await ingreso("hab-205", ana.id, 4000, "clave-cyt-1");
    await e.llamar("POST", ruta(RUTAS.registrarSalida, primero.alquiler.id), cajero, {});
    await ingreso("hab-105", ana.id, 4000, "clave-cyt-2");
    await ingreso("hab-106", luis.id, 4000, "clave-cyt-3");
    await ingreso("hab-206", null, 4000, "clave-cyt-4");

    const { clientes } = await reporte(admin);
    expect(clientes).toEqual([
      { clienteId: ana.id, documento: "12345678", nombre: "Ana Quispe", alquileres: 2, ingresos: 8000 },
      { clienteId: luis.id, documento: null, nombre: "Luis Rojas", alquileres: 1, ingresos: 4000 },
    ]);
  });

  it("la ganancia usa el costo de los productos que lo tienen, y solo de los tickets vigentes", async () => {
    const conCosto = await producto("Agua", "7750000000011", 120);
    const sinCosto = await producto("Chicle", "7750000000012", null);
    const vender = (productoId: string, monto: number, clave: string) =>
      e.llamar(
        "POST",
        RUTAS.registrarVenta,
        cajero,
        { items: [{ productoId, cantidadMilesimas: 2000 }], esHuesped: false, habitacionReferenciaId: null, ajuste: null, pagos: [efectivo(monto)] },
        clave,
      );
    const v1 = await vender(conCosto, 700, "clave-cyt-v1");
    expect(v1.statusCode, v1.body).toBe(201);
    expect((await vender(sinCosto, 700, "clave-cyt-v2")).statusCode).toBe(201);
    const anulada = await vender(conCosto, 700, "clave-cyt-v3");
    await e.dejarTurnoAbierto("admin");
    await e.llamar("POST", ruta(RUTAS.anularTicket, anulada.json<{ id: string }>().id), admin, { motivo: "error", codigoAutorizacion: null }, "clave-cyt-v4");

    const { tienda } = await reporte(admin);
    expect(tienda).toEqual({ venta: 1400, ventaConCosto: 700, costo: 240, ganancia: 460 });
  });

  it("sin permiso de clientes ni de productos, esas partes llegan en null; el Cajero no ve reportes", async () => {
    await e.crearRango("solo-reportes", ["reports.view"]);
    await e.crearUsuario("lector", ["solo-reportes"]);
    const lector = await e.login("lector");
    expect(await reporte(lector)).toEqual({ clientes: null, tienda: null });
    expect((await e.llamar("GET", `${RUTAS.reporteClientesYTienda}${periodo}`, cajero)).statusCode).toBe(403);
  });
});
