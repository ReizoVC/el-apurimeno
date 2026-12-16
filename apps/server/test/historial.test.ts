import {
  GenerarCodigoAutorizacionRespuestaSchema,
  HistorialSchema,
  ProductoSchema,
  RUTAS,
  RegistrarIngresoRespuestaSchema,
  TicketSchema,
} from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ID_CLIENTE, efectivo, prepararEntorno, ruta, type Entorno } from "./entorno.js";

// Decisión 48. El entorno empieza el 23/09/2026 a las 09:00 de Lima.
let e: Entorno;
let cajero: string;
let admin: string;
let productoId: string;
let n = 0;

beforeEach(async () => {
  e = await prepararEntorno();
  cajero = await e.login("cajero");
  admin = await e.login("admin");
  await e.llamar("POST", RUTAS.abrirTurno, cajero, { efectivoInicial: 5000 });
  const producto = {
    categoriaId: null,
    nombre: "Agua",
    sku: null,
    codigoBarras: null,
    unidad: "UNIDAD",
    precioHuesped: 250,
    precioPublico: 250,
    costo: null,
    controlaStock: false,
    stockMinimo: null,
    stockOptimo: null,
    activo: true,
  };
  productoId = ProductoSchema.parse((await e.llamar("POST", RUTAS.productos, admin, producto)).json()).id;
});
afterEach(() => e.cerrar());

const DIA_23 = "desde=2026-09-23T05:00:00.000Z&hasta=2026-09-24T05:00:00.000Z";
const DIA_24 = "desde=2026-09-24T05:00:00.000Z&hasta=2026-09-25T05:00:00.000Z";
const historial = async (consulta = DIA_23) =>
  HistorialSchema.parse((await e.llamar("GET", `${RUTAS.historial}?${consulta}`, admin)).json());
const ingreso = async (habitacionId: string) => {
  const cuerpo = { habitacionId, clienteId: ID_CLIENTE, horasAdicionalesAlIngreso: 0, ajuste: null, pagos: [efectivo(4000)] };
  return RegistrarIngresoRespuestaSchema.parse((await e.llamar("POST", RUTAS.registrarIngreso, cajero, cuerpo, `historial-${++n}`)).json());
};
const vender = async (habitacionReferenciaId: string | null, unidades: number) => {
  const cuerpo = {
    items: [{ productoId, cantidadMilesimas: unidades * 1000 }],
    esHuesped: habitacionReferenciaId !== null,
    habitacionReferenciaId,
    ajuste: null,
    pagos: [efectivo(250 * unidades)],
  };
  return TicketSchema.parse((await e.llamar("POST", RUTAS.registrarVenta, cajero, cuerpo, `historial-${++n}`)).json());
};

describe("Historial (decisión 48)", () => {
  it("junta la habitación con lo que compró quien la ocupaba, y deja suelta la venta sin habitación", async () => {
    await ingreso("hab-205");
    e.reloj.avanzarMinutos(10);
    await vender("hab-205", 2);
    await vender(null, 1);

    const { filas, resumen } = await historial();
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({ alquiler: null, habitacionNumero: null, cliente: null, totalTienda: 250 });
    expect(filas[1]).toMatchObject({ habitacionNumero: "205", cliente: { id: ID_CLIENTE }, totalHabitacion: 4000, totalTienda: 500 });
    expect(filas[1]?.cobros.map((c) => c.origen)).toEqual(["INGRESO_ALQUILER", "VENTA_TIENDA"]);
    expect(filas[1]?.cobros[1]).toMatchObject({ productos: [{ descripcion: "Agua", cantidad: 2000 }], metodosPago: ["Efectivo"] });
    expect(resumen).toMatchObject({ habitaciones: 4000, tienda: 750, ventasTienda: 2, alquileres: 1, clientes: 1 });

    // Los filtros dejan fuera la venta suelta y la otra habitación.
    expect((await historial(`${DIA_23}&habitacionId=hab-205`)).filas).toHaveLength(1);
    expect((await historial(`${DIA_23}&clienteId=${ID_CLIENTE}`)).filas).toHaveLength(1);
    expect((await historial(`${DIA_23}&habitacionId=hab-105`)).filas).toEqual([]);
  });

  it("lo que compra pasada la medianoche va en el día del ingreso, una sola vez", async () => {
    await ingreso("hab-205");
    e.reloj.avanzarMinutos(16 * 60);
    cajero = await e.login("cajero");
    admin = await e.login("admin");
    await vender("hab-205", 1);
    expect((await historial(DIA_23)).resumen).toMatchObject({ tienda: 250, alquileres: 1 });
    expect((await historial(DIA_24)).filas).toEqual([]);
  });

  it("quien entró sin pagar sale con lo que debe", async () => {
    const cuerpo = { habitacionId: "hab-105", clienteId: ID_CLIENTE, horasAdicionalesAlIngreso: 0, ajuste: null };
    await e.llamar("POST", RUTAS.registrarIngresoSinCobrar, cajero, cuerpo, "historial-deuda");
    expect((await historial()).filas).toMatchObject([{ habitacionNumero: "105", alquiler: { debe: 4000 }, cobros: [], totalHabitacion: 0 }]);
  });

  it("los anulados salen aparte, con el cliente, quién anuló y quién autorizó", async () => {
    const { ticket } = await ingreso("hab-205");
    const venta = await vender("hab-205", 1);
    const codigo = GenerarCodigoAutorizacionRespuestaSchema.parse((await e.llamar("POST", RUTAS.generarCodigoAutorizacion, admin, {})).json()).codigo;
    expect(
      (await e.llamar("POST", ruta(RUTAS.anularTicket, venta.id), cajero, { motivo: "la devolvió", codigoAutorizacion: codigo }, "historial-a")).statusCode,
    ).toBe(201);
    await e.dejarTurnoAbierto("admin");
    expect(
      (await e.llamar("POST", ruta(RUTAS.anularTicket, ticket.id), admin, { motivo: "otra habitación", codigoAutorizacion: null }, "historial-b")).statusCode,
    ).toBe(201);

    const { filas, anulados, resumenAnulados } = await historial();
    expect(filas).toEqual([]);
    const deTienda = anulados.find((a) => a.cobro.origen === "VENTA_TIENDA");
    const deHabitacion = anulados.find((a) => a.cobro.origen === "INGRESO_ALQUILER");
    expect(deTienda).toMatchObject({ motivo: "la devolvió", anuladoPorNombre: "cajero", autorizadoPorNombre: "admin", habitacionNumero: "205", cobro: { monto: 250 } });
    expect(deHabitacion).toMatchObject({ motivo: "otra habitación", anuladoPorNombre: "admin", autorizadoPorNombre: null, cobro: { monto: 4000 } });
    expect(deTienda?.clienteNombre).not.toBeNull();
    expect(deTienda?.clienteNombre).toBe(deHabitacion?.clienteNombre);
    expect(resumenAnulados).toMatchObject({ cantidad: 2, monto: 4250, porTrabajador: [{ nombre: "admin" }, { nombre: "cajero" }] });
    expect((await historial(`${DIA_23}&clienteId=${ID_CLIENTE}`)).anulados).toHaveLength(2);
    expect((await historial(`${DIA_23}&habitacionId=hab-105`)).anulados).toEqual([]);
  });

  it("exige client_pricing.manage y un periodo", async () => {
    expect((await e.llamar("GET", `${RUTAS.historial}?${DIA_23}`, cajero)).statusCode).toBe(403);
    expect((await e.llamar("GET", RUTAS.historial, admin)).statusCode).toBe(400);
  });
});
