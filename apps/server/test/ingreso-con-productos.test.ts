import { RUTAS, RegistrarIngresoRespuestaSchema } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { efectivo, prepararEntorno, type Entorno } from "./entorno.js";

let e: Entorno;
let cajero: string;

beforeEach(async () => {
  e = await prepararEntorno();
  cajero = await e.login("cajero");
  await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 0 });
  await e.prisma.categoriaProducto.create({ data: { id: "cat-1", nombre: "Bebidas" } });
  await e.prisma.producto.create({
    data: { id: "p-agua", categoriaId: "cat-1", nombre: "Agua", codigoBarras: null, precioHuesped: 150, precioPublico: 200, controlaStock: true, stock: 5000, activo: true },
  });
});
afterEach(() => e.cerrar());

const ingreso = (cuerpo: object, clave = "clave-ingreso-1") =>
  e.llamar(
    "POST",
    RUTAS.registrarIngreso,
    cajero,
    { habitacionId: "hab-205", clienteId: null, horasAdicionalesAlIngreso: 0, ajuste: null, ...cuerpo },
    clave,
  );
const conAgua = (milesimas = 2000) => ({ items: [{ productoId: "p-agua", cantidadMilesimas: milesimas }], confirmarSinStock: false });

describe("Ingreso con productos (decisión 37)", () => {
  it("un cobro, dos tickets: la habitación y la venta a huésped, con el pago repartido y el vuelto en la venta", async () => {
    const r = await ingreso({ pagos: [efectivo(4300, 5000)], productos: conAgua() });
    expect(r.statusCode).toBe(201);
    const { ticket, venta, alquiler } = RegistrarIngresoRespuestaSchema.parse(r.json());
    expect(ticket).toMatchObject({ origen: "INGRESO_ALQUILER", total: 4000, pagos: [{ monto: 4000, montoRecibido: 4000, vuelto: 0 }] });
    expect(venta).toMatchObject({
      origen: "VENTA_TIENDA",
      numero: ticket.numero + 1,
      total: 300,
      habitacionReferenciaId: "hab-205",
      lineas: [{ tipo: "PRODUCTO", productoId: "p-agua", precioUnitario: 150, importe: 300 }],
      pagos: [{ monto: 300, montoRecibido: 1000, vuelto: 700 }],
    });
    expect(alquiler.estado).toBe("ABIERTO");
    expect((await e.prisma.producto.findUniqueOrThrow({ where: { id: "p-agua" } })).stock).toBe(3000);
    expect(await e.prisma.movimientoInventario.count({ where: { ticketId: venta!.id } })).toBe(1);
    expect(await e.prisma.registroAuditoria.count({ where: { accion: "VENTA_REGISTRADA", entidadId: venta!.id } })).toBe(1);
    // Un solo comprobante: el del ingreso, que sale combinado; la venta no encola el suyo.
    expect(await e.prisma.trabajoImpresion.count({ where: { ticketId: ticket.id } })).toBe(1);
    expect(await e.prisma.trabajoImpresion.count({ where: { ticketId: venta!.id } })).toBe(0);
  });

  it("un reintento con la misma clave devuelve los mismos dos tickets sin cobrar de nuevo", async () => {
    const primero = RegistrarIngresoRespuestaSchema.parse((await ingreso({ pagos: [efectivo(4300)], productos: conAgua() })).json());
    const segundo = RegistrarIngresoRespuestaSchema.parse((await ingreso({ pagos: [efectivo(4300)], productos: conAgua() })).json());
    expect(segundo.ticket.id).toBe(primero.ticket.id);
    expect(segundo.venta?.id).toBe(primero.venta?.id);
    expect(await e.prisma.ticket.count()).toBe(2);
  });

  it("sin productos, la respuesta trae venta null y nada cambia", async () => {
    const r = RegistrarIngresoRespuestaSchema.parse((await ingreso({ pagos: [efectivo(4000)] })).json());
    expect(r.venta).toBeNull();
    expect(await e.prisma.ticket.count()).toBe(1);
  });

  it("si el pago no cubre los dos totales, o falta stock sin confirmar, no se guarda nada", async () => {
    expect((await ingreso({ pagos: [efectivo(4000)], productos: conAgua() })).json()).toMatchObject({ codigo: "PAYMENT_INSUFFICIENT" });
    const sinStock = await ingreso({ pagos: [efectivo(4000 + 150 * 6)], productos: conAgua(6000) }, "clave-ingreso-2");
    expect(sinStock.statusCode).toBeGreaterThanOrEqual(400);
    expect(await e.prisma.ticket.count()).toBe(0);
    expect(await e.prisma.alquiler.count()).toBe(0);
    expect((await e.prisma.habitacion.findUniqueOrThrow({ where: { id: "hab-205" } })).estado).toBe("LIBRE");
  });

  it("el ajuste solo cambia la habitación", async () => {
    const admin = await e.login("admin");
    await e.llamar("POST", RUTAS.abrirTurno, admin, { efectivoInicial: 0 });
    const r = await e.llamar(
      "POST",
      RUTAS.registrarIngreso,
      admin,
      { habitacionId: "hab-205", clienteId: null, horasAdicionalesAlIngreso: 0, ajuste: { montoAjustado: 4500, motivo: "Temporada" }, pagos: [efectivo(4800)], productos: conAgua() },
      "clave-ingreso-3",
    );
    const { ticket, venta } = RegistrarIngresoRespuestaSchema.parse(r.json());
    expect(ticket.total).toBe(4500);
    expect(venta?.total).toBe(300);
  });
});
