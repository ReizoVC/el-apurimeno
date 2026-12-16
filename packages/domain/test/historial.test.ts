import type { AnuladoHistorial, CobroHistorial } from "@apurimeno/contracts";
import { describe, expect, it } from "vitest";
import { armarHistorial, estanciaDeVenta } from "../src/index.js";

const en = (hora: string) => `2026-12-15T${hora}:00.000Z`;
const cobro = (origen: CobroHistorial["origen"], monto: number): CobroHistorial => ({
  ticketId: `t-${origen}-${monto}`,
  origen,
  horas: 0,
  productos: [],
  monto,
  metodosPago: ["Efectivo"],
});
const estadia = (id: string, cuando: string, cliente: string | null, cobros: CobroHistorial[]) => ({
  cuando,
  alquiler: { id, cerradoEn: null, salidaSinPago: false, debe: 0 },
  habitacionNumero: "304",
  cliente: cliente === null ? null : { id: cliente, nombre: cliente },
  cajeroNombre: "rosa",
  cobros,
});

describe("Historial (decisión 48 de contracts)", () => {
  it("una venta es de quien ocupaba la habitación en ese momento", () => {
    const a = { id: "a", habitacionId: "h1", ingresoEn: en("10:00"), cerradoEn: en("12:00") };
    const b = { id: "b", habitacionId: "h1", ingresoEn: en("12:00"), cerradoEn: null };
    const de = (habitacionReferenciaId: string | null, hora: string) =>
      estanciaDeVenta({ habitacionReferenciaId, creadoEn: en(hora) }, [a, b])?.id ?? null;
    expect(de("h1", "10:00")).toBe("a");
    expect(de("h1", "11:59")).toBe("a");
    expect(de("h1", "12:00")).toBe("b");
    expect(de("h1", "09:59")).toBeNull();
    expect(de("h2", "11:00")).toBeNull();
    expect(de(null, "11:00")).toBeNull();
  });

  it("separa habitación y tienda, ordena lo más nuevo primero y destaca a quien vino más", () => {
    const { filas, resumen } = armarHistorial(
      [
        estadia("a", en("10:00"), "Luis", [cobro("INGRESO_ALQUILER", 4000), cobro("VENTA_TIENDA", 500)]),
        estadia("b", en("15:00"), "Luis", [cobro("INGRESO_ALQUILER", 5000), cobro("HORA_ADICIONAL", 1000)]),
        estadia("c", en("12:00"), "Elena", []),
        { ...estadia("d", en("13:00"), null, [cobro("VENTA_TIENDA", 300)]), alquiler: null },
      ],
      [],
    );
    expect(filas.map((f) => f.cuando)).toEqual([en("15:00"), en("13:00"), en("12:00"), en("10:00")]);
    expect(filas[3]).toMatchObject({ totalHabitacion: 4000, totalTienda: 500 });
    expect(resumen).toEqual({
      habitaciones: 10000,
      tienda: 800,
      ventasTienda: 2,
      alquileres: 3,
      clientes: 2,
      masFrecuente: { nombre: "Luis", veces: 2 },
    });
  });

  it("con un empate no destaca a nadie", () => {
    const filas = ["Luis", "Elena"].flatMap((c) => [estadia(`${c}1`, en("10:00"), c, []), estadia(`${c}2`, en("11:00"), c, [])]);
    expect(armarHistorial(filas, []).resumen.masFrecuente).toBeNull();
    expect(armarHistorial(filas.slice(0, 1), []).resumen.masFrecuente).toBeNull();
  });

  it("suma los anulados por trabajador, primero el de mayor monto", () => {
    const anulado = (nombre: string, monto: number, hora: string): AnuladoHistorial => ({
      cobro: cobro("INGRESO_ALQUILER", monto),
      cobradoEn: en("08:00"),
      anuladoEn: en(hora),
      habitacionNumero: "202",
      clienteNombre: null,
      motivo: "error",
      anuladoPorNombre: nombre,
      autorizadoPorNombre: null,
    });
    const { anulados, resumenAnulados } = armarHistorial([], [anulado("B", 2400, "09:00"), anulado("A", 3000, "10:00"), anulado("A", 4000, "11:00")]);
    expect(anulados.map((a) => a.cobro.monto)).toEqual([4000, 3000, 2400]);
    expect(resumenAnulados).toEqual({
      cantidad: 3,
      monto: 9400,
      porTrabajador: [
        { nombre: "A", cantidad: 2, monto: 7000 },
        { nombre: "B", cantidad: 1, monto: 2400 },
      ],
    });
  });
});
