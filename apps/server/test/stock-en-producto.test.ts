import { ProductoSchema, RUTAS } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { efectivo, prepararEntorno, ruta, type Entorno } from "./entorno.js";

// Stock en milésimas (decisión 31): `u(3)` = 3 unidades.
const u = (unidades: number) => unidades * 1000;

let e: Entorno;
let admin: string;

const ficha = (extra: Record<string, unknown> = {}) => ({
  categoriaId: "cat-bebidas",
  nombre: "Gaseosa",
  sku: null,
  codigoBarras: null,
  unidad: "UNIDAD",
  precioHuesped: 400,
  precioPublico: 350,
  costo: null,
  controlaStock: true,
  stockMinimo: null,
  stockOptimo: null,
  activo: true,
  ...extra,
});
const crear = (extra: Record<string, unknown> = {}) =>
  e.llamar("POST", RUTAS.productos, admin, ficha(extra));
const editar = (id: string, extra: Record<string, unknown> = {}) =>
  e.llamar("PUT", ruta(RUTAS.producto, id), admin, ficha(extra));
const conteos = (productoId: string) =>
  e.prisma.movimientoInventario.findMany({
    where: { productoId, tipo: "CONTEO" },
  });

beforeEach(async () => {
  e = await prepararEntorno();
  admin = await e.login("admin");
  await e.prisma.categoriaProducto.create({
    data: { id: "cat-bebidas", nombre: "Bebidas" },
  });
});
afterEach(() => e.cerrar());

describe("Stock al crear y editar un producto (decisión 38)", () => {
  it("al crear, lo contado queda como conteo en el kardex y auditado", async () => {
    const r = await crear({ stockContado: u(12) });
    expect(r.statusCode).toBe(201);
    const producto = ProductoSchema.parse(r.json());
    expect(producto.stock).toBe(u(12));
    expect(await conteos(producto.id)).toMatchObject([{ cantidad: u(12) }]);
    expect(
      await e.prisma.registroAuditoria.findFirstOrThrow({
        where: { accion: "STOCK_CONTADO", entidadId: producto.id },
      }),
    ).toMatchObject({
      valorPrevio: { stock: 0 },
      valorNuevo: { stock: u(12) },
    });
  });

  it("sin stock contado, o un cliente anterior que no lo envía, empieza en 0 sin movimientos", async () => {
    const vacio = ProductoSchema.parse(
      (await crear({ stockContado: null })).json(),
    );
    const anterior = ProductoSchema.parse(
      (await crear({ nombre: "Agua" })).json(),
    );
    expect([vacio.stock, anterior.stock]).toEqual([0, 0]);
    expect(await e.prisma.movimientoInventario.count()).toBe(0);
  });

  it("al editar, un número distinto se guarda como conteo; el mismo número no deja movimiento", async () => {
    const { id } = ProductoSchema.parse(
      (await crear({ stockContado: u(10) })).json(),
    );
    expect(
      (
        await editar(id, {
          precioPublico: 380,
          stockContado: u(10),
          stockVisto: u(10),
        })
      ).statusCode,
    ).toBe(200);
    expect(await conteos(id)).toHaveLength(1);
    const r = await editar(id, { stockContado: u(7), stockVisto: u(10) });
    expect(ProductoSchema.parse(r.json()).stock).toBe(u(7));
    expect((await conteos(id)).map((m) => m.cantidad)).toEqual(
      expect.arrayContaining([u(10), -u(3)]),
    );
  });

  it("si el stock cambió desde que se abrió el producto, se rechaza y no se guarda nada", async () => {
    const { id } = ProductoSchema.parse(
      (await crear({ stockContado: u(10) })).json(),
    );
    const cajero = await e.login("cajero");
    await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 0 });
    const venta = await e.llamar(
      "POST",
      RUTAS.registrarVenta,
      cajero,
      {
        items: [{ productoId: id, cantidadMilesimas: u(1) }],
        esHuesped: false,
        habitacionReferenciaId: null,
        ajuste: null,
        pagos: [efectivo(350)],
      },
      "clave-venta-stock-1",
    );
    expect(venta.statusCode).toBe(201);
    const r = await editar(id, {
      nombre: "Gaseosa grande",
      stockContado: u(20),
      stockVisto: u(10),
    });
    expect(r.json()).toMatchObject({
      codigo: "INVALID_STATE_TRANSITION",
      mensaje: "El stock cambió, abra el producto de nuevo",
    });
    const fila = await e.prisma.producto.findUniqueOrThrow({ where: { id } });
    expect([fila.nombre, fila.stock]).toEqual(["Gaseosa", u(9)]);
  });

  it("un producto que no controla stock no acepta stock contado", async () => {
    expect(
      (await crear({ controlaStock: false, stockContado: u(3) })).statusCode,
    ).toBeGreaterThanOrEqual(400);
    expect(await e.prisma.producto.count()).toBe(0);
  });
});
