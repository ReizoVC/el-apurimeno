import { describe, expect, it } from "vitest";
import { calcularEstadisticas } from "../src/index.js";

// Del lunes 7 al martes 15 de diciembre de 2026: dos lunes, dos martes y uno de cada otro día.
const DIAS = ["07", "08", "09", "10", "11", "12", "13", "14", "15"].map((d) => `2026-12-${d}`);
const ventas = (porDia: Record<string, number>, tienda = 0) => {
  const total = Object.values(porDia).reduce((s, m) => s + m, 0);
  return {
    total,
    porDia: Object.entries(porDia).map(([d, t]) => ({ dia: `2026-12-${d}`, total: t })),
    porOrigen: [
      { origen: "INGRESO_ALQUILER" as const, total: total - tienda },
      { origen: "VENTA_TIENDA" as const, total: tienda },
    ],
  };
};

describe("Estadísticas (decisión 49 de contracts)", () => {
  it("promedia por día de la semana y cuenta como cero los días sin ventas", () => {
    const e = calcularEstadisticas(DIAS, ventas({ "07": 20000, "08": 10000, "12": 50000, "13": 30000, "14": 10000 }, 5000), 12, []);
    expect(e).toMatchObject({ total: 120000, habitaciones: 115000, tienda: 5000 });
    // Lunes (200 + 100) / 2; martes (100 + 0) / 2.
    expect(e.porDiaSemana).toEqual([15000, 5000, 0, 0, 0, 50000, 30000]);
    expect(e.mejorDia).toEqual({ dia: "2026-12-12", total: 50000 });
    expect(e.peorDia?.total).toBe(0);
    expect(e.promedioFinDeSemana).toBe(40000);
    expect(e.promedioLaborables).toBe(Math.round(40000 / 7));
    expect(e.entradasPorDia).toBe(1.3);
    expect(e.porDia).toHaveLength(9);
  });

  it("el promedio de cada cajero es por turno, no por total", () => {
    const turnos = [
      { cajero: "rosa", vendido: 10000 },
      { cajero: "rosa", vendido: 12000 },
      { cajero: "rosa", vendido: 11000 },
      { cajero: "luz", vendido: 15000 },
    ];
    expect(calcularEstadisticas(DIAS, ventas({}), 0, turnos).porCajero).toEqual([
      { nombre: "luz", turnos: 1, promedio: 15000 },
      { nombre: "rosa", turnos: 3, promedio: 11000 },
    ]);
  });

  it("sin días, con uno solo o con todos iguales no inventa promedios ni un mejor día", () => {
    expect(calcularEstadisticas([], ventas({}), 0, [])).toMatchObject({
      mejorDia: null,
      peorDia: null,
      promedioFinDeSemana: null,
      promedioLaborables: null,
      entradasPorDia: null,
      porDiaSemana: [null, null, null, null, null, null, null],
    });
    expect(calcularEstadisticas(["2026-12-07"], ventas({ "07": 100 }), 1, [])).toMatchObject({ mejorDia: null, promedioLaborables: 100, promedioFinDeSemana: null });
    expect(calcularEstadisticas(DIAS, ventas({}), 0, []).mejorDia).toBeNull();
  });
});
