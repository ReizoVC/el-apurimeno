import { describe, expect, it } from "vitest";
import {
  aTextoSoles,
  abreviaturaUnidad,
  cantidad,
  cantidadConUnidad,
  diaLima,
  leerCantidad,
  diaCorto,
  diaLargo,
  diaYHora,
  diasEntre,
  duracion,
  fechaHora,
  fechaHoraCorta,
  hace,
  hora,
  hora12,
  nombreMes,
  ultimoDelMes,
  inicioDiaLima,
  leerSoles,
  nombreDia,
  periodoDeDias,
  soles,
  sumarDias,
} from "../src/index.js";

describe("Dinero", () => {
  it("muestra céntimos como soles, con signo", () => {
    expect(soles(2500)).toBe("S/ 25.00");
    expect(soles(5)).toBe("S/ 0.05");
    expect(soles(-500)).toBe("-S/ 5.00");
    expect(aTextoSoles(4050)).toBe("40.50");
  });

  it("lee montos escritos a mano, con punto o coma", () => {
    expect(leerSoles("40")).toBe(4000);
    expect(leerSoles(" 40.5 ")).toBe(4050);
    expect(leerSoles("40,05")).toBe(4005);
    for (const malo of ["", "-1", "4.005", "abc", "1e3"]) expect(leerSoles(malo)).toBeNull();
  });
});

describe("Días de Lima (UTC−5)", () => {
  it("las 03:00 UTC del 24 son todavía el 23; las 05:00, ya el 24", () => {
    expect(diaLima("2026-09-24T03:00:00.000Z")).toBe("2026-09-23");
    expect(diaLima(new Date("2026-09-24T05:00:00.000Z"))).toBe("2026-09-24");
  });

  it("un día empieza a las 05:00 UTC y un periodo cubre sus días completos", () => {
    expect(inicioDiaLima("2026-09-23").toISOString()).toBe("2026-09-23T05:00:00.000Z");
    expect(periodoDeDias("2026-09-23", "2026-09-24")).toEqual({
      desde: "2026-09-23T05:00:00.000Z",
      hasta: "2026-09-25T05:00:00.000Z",
    });
  });

  it("suma días cruzando meses y años, y lista los días de un rango", () => {
    expect(sumarDias("2026-09-30", 1)).toBe("2026-10-01");
    expect(sumarDias("2027-01-01", -1)).toBe("2026-12-31");
    expect(diasEntre("2026-09-29", "2026-10-02")).toEqual(["2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"]);
    expect(diasEntre("2026-09-29", "2026-09-28")).toEqual([]);
  });

  it("rechaza días y fechas mal escritos", () => {
    expect(() => sumarDias("2026-13-40", 1)).toThrow(RangeError);
    expect(() => sumarDias("2026-02-30", 1)).toThrow(RangeError);
    expect(() => diaLima("ayer")).toThrow(RangeError);
  });
});

describe("Horas en pantalla", () => {
  const instante = "2026-09-26T19:05:00.000Z";

  it("en hora de Lima", () => {
    expect(hora(instante)).toBe("14:05");
    expect(fechaHora(instante)).toBe("26/09/2026, 14:05");
    expect(fechaHoraCorta(instante)).toBe("26/09, 14:05");
    expect(nombreDia("2026-09-26")).toBe("sáb, 26/09");
    expect(fechaHoraCorta("2026-09-27T04:30:00.000Z")).toBe("26/09, 23:30");
  });

  it("duraciones y el tiempo transcurrido", () => {
    expect(duracion(65 * 60_000)).toBe("1 h 05 min");
    expect(duracion(-12 * 60_000)).toBe("12 min");
    const ahora = new Date("2026-09-26T20:15:00.000Z");
    expect(hace("2026-09-26T20:14:50.000Z", ahora)).toBe("hace menos de un minuto");
    expect(hace("2026-09-26T20:03:00.000Z", ahora)).toBe("hace 12 min");
    expect(hace("2026-09-26T18:05:00.000Z", ahora)).toBe("hace 2 h 10 min");
    expect(hace("2026-09-23T20:15:00.000Z", ahora)).toBe("hace 3 días");
  });
});

describe("Cantidades en milésimas (decisión 31 de contracts)", () => {
  it("muestra sin ceros sobrantes y con la abreviatura de su unidad", () => {
    expect(cantidad(2500)).toBe("2.5");
    expect(cantidad(3000)).toBe("3");
    expect(cantidad(250)).toBe("0.25");
    expect(cantidad(-1500)).toBe("-1.5");
    expect(cantidad(0)).toBe("0");
    expect(cantidadConUnidad(2500, "METRO")).toBe("2.5 m");
    expect(cantidadConUnidad(750, "KILOGRAMO")).toBe("0.75 kg");
    expect(cantidadConUnidad(4000, "UNIDAD")).toBe("4");
    expect(abreviaturaUnidad("LITRO")).toBe("L");
  });

  it("lee con punto o coma, hasta tres decimales, y solo enteros si la unidad no admite decimales", () => {
    expect(leerCantidad("2,5", true)).toBe(2500);
    expect(leerCantidad(" 0.125 ", true)).toBe(125);
    expect(leerCantidad("3", false)).toBe(3000);
    expect(leerCantidad("0", false)).toBe(0);
    expect(leerCantidad("2.5", false)).toBeNull();
    expect(leerCantidad("1.2345", true)).toBeNull();
    expect(leerCantidad("-1", true)).toBeNull();
    expect(leerCantidad("", true)).toBeNull();
  });
});

describe("fechas para leer", () => {
  it("día largo y hora de 12 horas, en Lima", () => {
    expect(diaLargo("2026-12-15")).toBe("martes 15 de diciembre");
    expect(diaCorto("2026-12-15")).toBe("mar 15 dic");
    expect(nombreMes("2026-09")).toBe("setiembre");
    expect(() => nombreMes("2026-13")).toThrow(RangeError);
    expect(ultimoDelMes("2026-12-15")).toBe("2026-12-31");
    expect(ultimoDelMes("2028-02-01")).toBe("2028-02-29");
    expect(hora12("2026-12-16T01:05:00.000Z")).toBe("8:05 p. m.");
    expect(hora12("2026-12-15T05:00:00.000Z")).toBe("12:00 a. m.");
    expect(hora12("2026-12-15T17:30:00.000Z")).toBe("12:30 p. m.");
    // 01:05 UTC del 16 todavía es el 15 en Lima.
    expect(diaYHora("2026-12-16T01:05:00.000Z")).toBe("mar 15 dic, 8:05 p. m.");
    expect(diaYHora("2026-12-16T13:00:00.000Z")).toBe("mié 16 dic, 8:00 a. m.");
  });
});
