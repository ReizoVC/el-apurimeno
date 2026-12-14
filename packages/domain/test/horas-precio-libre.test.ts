import type { HoraAdicional } from "@apurimeno/contracts";
import { describe, expect, it } from "vitest";
import {
  REGLA_AJUSTE_HORAS,
  aplicarAjustePuntual,
  aplicarAnulacionHoraAdicional,
  iniciarAlquiler,
  registrarHoraAdicional,
  reglaAjusteIngreso,
} from "../src/index.js";
import {
  PARAMETROS,
  alquiler,
  contexto,
  en,
  habitacion,
  turnoAbierto,
} from "./fixtures.js";

// Decisión 39 de contracts: precio libre en las horas adicionales y varias horas de una vez.
const codigo = (c: string) => expect.objectContaining({ codigo: c });

describe("Varias horas adicionales de una vez", () => {
  it("3 horas antes de vencer: la salida pasa de 22:00 a 01:00 y se cotizan 3 × S/ 8.00", () => {
    const r = registrarHoraAdicional(
      alquiler(),
      turnoAbierto(),
      en("20:00"),
      3,
    );
    expect(r.alquiler.salidaProgramadaEn).toBe(en("01:00", 24));
    expect(r.cotizacion.lineas[0]).toMatchObject({
      descripcion: "Horas adicionales",
      cantidad: 3000,
      importe: 2400,
    });
    expect(r.cotizacion.total).toBe(2400);
  });

  it("en sobretiempo cuentan desde el pago: 23:00 + 2 h = 01:00", () => {
    const r = registrarHoraAdicional(
      alquiler(),
      turnoAbierto(),
      en("23:00"),
      2,
    );
    expect(r.efecto.tipo).toBe("LIQUIDACION_SOBRETIEMPO");
    expect(r.alquiler.salidaProgramadaEn).toBe(en("01:00", 24));
  });

  it("no acepta 0 horas ni más de 24", () => {
    expect(() =>
      registrarHoraAdicional(alquiler(), turnoAbierto(), en("20:00"), 0),
    ).toThrow(RangeError);
    expect(() =>
      registrarHoraAdicional(alquiler(), turnoAbierto(), en("20:00"), 25),
    ).toThrow(RangeError);
  });

  it("anular un cobro de 3 horas devuelve las 3; la de 1 hora vigente se mantiene", () => {
    const hora = (
      id: string,
      creadoEn: string,
      antes: string,
      despues: string,
    ): HoraAdicional => ({
      id,
      alquilerId: "alq-1",
      ticketId: `t-${id}`,
      tipo: "EXTENSION_ANTICIPADA",
      salidaAnterior: antes,
      salidaNueva: despues,
      creadoPorId: "cajero-1",
      creadoEn,
    });
    // Base 22:00 → 3 horas → 01:00 → 1 hora → 02:00.
    const tres = hora("h1", en("20:00"), en("22:00"), en("01:00", 24));
    const una = hora("h2", en("21:00"), en("01:00", 24), en("02:00", 24));
    const extendido = alquiler({ salidaProgramadaEn: en("02:00", 24) });
    expect(
      aplicarAnulacionHoraAdicional(extendido, [una]).salidaProgramadaEn,
    ).toBe(en("23:00"));
    expect(
      aplicarAnulacionHoraAdicional(extendido, [tres]).salidaProgramadaEn,
    ).toBe(en("01:00", 24));
  });
});

describe("Precio libre de las horas", () => {
  const horas = registrarHoraAdicional(
    alquiler(),
    turnoAbierto(),
    en("20:00"),
    3,
  ).cotizacion;

  it("en habitación ocupada baja sin motivo: 3 horas por S/ 15.00", () => {
    const c = aplicarAjustePuntual(horas, 1500, "", REGLA_AJUSTE_HORAS);
    expect(c.total).toBe(1500);
    expect(c.lineas.at(-1)).toMatchObject({
      tipo: "AJUSTE_PUNTUAL",
      importe: -900,
    });
    expect(c.ajustePuntual).toEqual({
      montoOriginal: 2400,
      montoAjustado: 1500,
      motivo: null,
    });
  });

  it("también sube, y guarda el motivo si lo hay", () => {
    const c = aplicarAjustePuntual(
      horas,
      3000,
      " feriado ",
      REGLA_AJUSTE_HORAS,
    );
    expect(c.ajustePuntual).toEqual({
      montoOriginal: 2400,
      montoAjustado: 3000,
      motivo: "feriado",
    });
  });

  it("al ingresar, las horas son libres pero la habitación no baja", () => {
    const ingreso = iniciarAlquiler(
      {
        habitacion: habitacion(),
        clienteId: null,
        preciosEspeciales: [],
        parametros: PARAMETROS,
        horasAdicionalesAlIngreso: 2,
        turno: turnoAbierto(),
      },
      contexto(en("14:00")),
    ).cotizacion;
    const regla = reglaAjusteIngreso(ingreso);
    expect(ingreso.total).toBe(4600);
    expect(aplicarAjustePuntual(ingreso, 3000, null, regla).total).toBe(3000);
    expect(() => aplicarAjustePuntual(ingreso, 2999, null, regla)).toThrow(
      codigo("ADJUSTMENT_BELOW_MINIMUM"),
    );
  });

  it("sin regla sigue RN-18: solo al alza y con motivo", () => {
    expect(() => aplicarAjustePuntual(horas, 2300, "x")).toThrow(
      codigo("ADJUSTMENT_BELOW_MINIMUM"),
    );
    expect(() => aplicarAjustePuntual(horas, 2500, " ")).toThrow(
      codigo("REASON_REQUIRED"),
    );
  });
});
