import type { MovimientoCaja, Ticket } from "@apurimeno/contracts";
import { describe, expect, it } from "vitest";
import {
  cierreExigeCodigo,
  editarMetodoPago,
  anularTicket,
  armarTicketCobro,
  asegurarTurnoAbierto,
  calcularEfectivoEsperado,
  cerrarTurno,
  cotizarVenta,
  forzarCierreTurno,
  pagoSinVuelto,
  prepararMovimientoCaja,
  detallarCierre,
} from "../src/index.js";
import { EFECTIVO, YAPE, contexto, en, producto, turnoAbierto, turnoCerrado } from "./fixtures.js";

const codigo = (c: string) => expect.objectContaining({ codigo: c });
const turno = turnoAbierto();

function cobro(monto: number, metodoPagoId: string, numero: number): Ticket {
  return armarTicketCobro(
    {
      numero,
      origen: "VENTA_TIENDA",
      turno,
      alquilerId: null,
      habitacionReferenciaId: null,
      cotizacion: cotizarVenta([{ producto: producto({ precioPublico: monto }), cantidad: 1000 }], false),
      pagos: [pagoSinVuelto(metodoPagoId, monto, null)],
      creadoPorId: "cajero-1",
    },
    contexto(en("12:00")),
  );
}

function movimiento(tipo: "INGRESO" | "RETIRO", monto: number): MovimientoCaja {
  return { id: `mov-${tipo}`, turnoId: turno.id, tipo, monto, motivo: "caja chica", creadoPorId: "cajero-1", creadoEn: en("13:00") };
}

describe("RN-32 · nada se cobra sin turno abierto", () => {
  it("rechaza con SHIFT_NOT_OPEN", () => {
    expect(() => asegurarTurnoAbierto(turnoCerrado)).toThrow(codigo("SHIFT_NOT_OPEN"));
  });

  it("tampoco se registran movimientos manuales", () => {
    expect(() => prepararMovimientoCaja(turnoCerrado, "RETIRO", 2000, "gasto")).toThrow(codigo("SHIFT_NOT_OPEN"));
  });

  it("un movimiento manual exige motivo y monto positivo (RF-42)", () => {
    expect(prepararMovimientoCaja(turno, "RETIRO", 2000, " gasto menor ")).toEqual({
      turnoId: turno.id,
      tipo: "RETIRO",
      monto: 2000,
      motivo: "gasto menor",
    });
    expect(() => prepararMovimientoCaja(turno, "RETIRO", 2000, "")).toThrow(codigo("REASON_REQUIRED"));
    expect(() => prepararMovimientoCaja(turno, "RETIRO", 0, "gasto")).toThrow(RangeError);
  });
});

describe("RN-33 · efectivo esperado", () => {
  it("inicial 100 + efectivo 250 + ingreso 20 − retiro 30 = 340 (RF-27)", () => {
    const esperado = calcularEfectivoEsperado(
      { ...turno, efectivoInicial: 10000 },
      [cobro(25000, EFECTIVO.id, 1)],
      [movimiento("INGRESO", 2000), movimiento("RETIRO", 3000)],
      [EFECTIVO, YAPE],
    );
    expect(esperado).toBe(34000);
  });

  it("una devolución en efectivo por anulación resta del turno donde se hace", () => {
    const original = cobro(3000, EFECTIVO.id, 1);
    const { compensatorio } = anularTicket(
      {
        ticket: original,
        motivo: "error",
        numero: 2,
        turno,
        usuario: { id: "admin-1", permisos: ["tickets.void"] },
        autorizacion: null,
      },
      contexto(en("12:30")),
    );
    expect(calcularEfectivoEsperado(turno, [original, compensatorio], [], [EFECTIVO])).toBe(10000);
  });
});

describe("RN-35 · los pagos digitales no afectan el efectivo", () => {
  it("un cobro por Yape no suma al esperado", () => {
    expect(calcularEfectivoEsperado(turno, [cobro(5000, YAPE.id, 1)], [], [EFECTIVO, YAPE])).toBe(10000);
  });
});

describe("RN-34 · arqueo ciego", () => {
  it("con el contado y el esperado registra la diferencia de −S/ 5.00 (escenario 31.4)", () => {
    const cerrado = cerrarTurno(turno, { efectivoContado: 33500, efectivoEsperado: 34000, comentario: "faltó cambio", ahora: en("20:00") });
    expect(cerrado).toMatchObject({ estado: "CERRADO", efectivoContado: 33500, efectivoEsperado: 34000, diferencia: -500 });
  });

  it("el contado no puede ser negativo", () => {
    expect(() => cerrarTurno(turno, { efectivoContado: -1, efectivoEsperado: 0, comentario: "x", ahora: en("20:00") })).toThrow(RangeError);
  });

  it("un turno cerrado no se vuelve a cerrar", () => {
    expect(() => cerrarTurno(turnoCerrado, { efectivoContado: 0, efectivoEsperado: 0, comentario: null, ahora: en("21:00") })).toThrow(
      codigo("SHIFT_NOT_OPEN"),
    );
  });
});

describe("PEND-05 · un cierre con diferencia exige comentario (decisión 15 de contracts)", () => {
  it("sin comentario, cualquier diferencia se rechaza con REASON_REQUIRED, aun de un céntimo", () => {
    expect(() => cerrarTurno(turno, { efectivoContado: 33999, efectivoEsperado: 34000, comentario: null, ahora: en("20:00") })).toThrow(
      codigo("REASON_REQUIRED"),
    );
    expect(() => cerrarTurno(turno, { efectivoContado: 34100, efectivoEsperado: 34000, comentario: "  ", ahora: en("20:00") })).toThrow(
      codigo("REASON_REQUIRED"),
    );
  });

  it("con comentario cierra y lo guarda", () => {
    const cerrado = cerrarTurno(turno, { efectivoContado: 34100, efectivoEsperado: 34000, comentario: " sobró una moneda ", ahora: en("20:00") });
    expect(cerrado.comentarioCierre).toBe("sobró una moneda");
  });

  it("sin diferencia el comentario es opcional", () => {
    const cerrado = cerrarTurno(turno, { efectivoContado: 34000, efectivoEsperado: 34000, comentario: null, ahora: en("20:00") });
    expect(cerrado).toMatchObject({ diferencia: 0, comentarioCierre: null });
  });
});

describe("Decisión 25 · el aviso de diferencia no sirve para adivinar el esperado", () => {
  it("los tres primeros intentos rechazados no piden código; desde el cuarto, cada uno lo pide", () => {
    expect([0, 1, 2].map(cierreExigeCodigo)).toEqual([false, false, false]);
    expect([3, 4, 10].map(cierreExigeCodigo)).toEqual([true, true, true]);
  });

  it("rechaza una cantidad de rechazos imposible", () => {
    expect(() => cierreExigeCodigo(-1)).toThrow(RangeError);
    expect(() => cierreExigeCodigo(1.5)).toThrow(RangeError);
  });
});

describe("Cierre forzado (CU-20, RF-43)", () => {
  it("un Administrador cierra el turno de otro, con o sin conteo ni comentario", () => {
    const cerrado = forzarCierreTurno(turno, {
      cerradoPorId: "admin-1",
      efectivoContado: 9000,
      efectivoEsperado: 10000,
      comentario: null,
      ahora: en("23:00"),
    });
    expect(cerrado).toMatchObject({ cierreForzado: true, cerradoPorId: "admin-1", diferencia: -1000, comentarioCierre: null });
  });

  it("no se fuerza el cierre del propio turno", () => {
    expect(() =>
      forzarCierreTurno(turno, { cerradoPorId: "cajero-1", efectivoContado: null, efectivoEsperado: 0, comentario: null, ahora: en("23:00") }),
    ).toThrow(codigo("INVALID_STATE_TRANSITION"));
  });
});

describe("RF-54 · edición de métodos de pago (decisión 20)", () => {
  it("se editan nombre, referencia y habilitación", () => {
    expect(editarMetodoPago(YAPE, { nombre: "Yape empresa", afectaCaja: false, requiereReferencia: true, activo: false })).toEqual({
      id: "yape",
      nombre: "Yape empresa",
      afectaCaja: false,
      requiereReferencia: true,
      activo: false,
    });
  });

  it("afectaCaja no cambia: alteraría el esperado de turnos abiertos (RN-35)", () => {
    expect(() => editarMetodoPago(YAPE, { ...YAPE, afectaCaja: true })).toThrow(
      expect.objectContaining({ codigo: "INVALID_STATE_TRANSITION" }),
    );
  });
});

describe("Detalle del cierre (decisión 46 de contracts)", () => {
  const original = cobro(3000, EFECTIVO.id, 1);
  const { compensatorio } = anularTicket(
    {
      ticket: original,
      motivo: "error",
      numero: 2,
      turno,
      usuario: { id: "admin-1", permisos: ["tickets.void"] },
      autorizacion: null,
    },
    contexto(en("12:30")),
  );
  const tickets: Ticket[] = [{ ...original, estado: "ANULADO" }, compensatorio, cobro(2500, EFECTIVO.id, 3), cobro(1800, YAPE.id, 4)];
  const movimientos = [movimiento("INGRESO", 1000), movimiento("RETIRO", 400)];

  it("separa lo cobrado y lo devuelto por método, y cuadra con el efectivo esperado", () => {
    const cerrado = { ...turno, estado: "CERRADO" as const };
    const r = detallarCierre(cerrado, tickets, movimientos, [EFECTIVO, YAPE]);
    expect(r).toEqual({
      turnoId: turno.id,
      porMetodoPago: [
        { metodoPagoId: EFECTIVO.id, nombre: EFECTIVO.nombre, afectaCaja: true, cobrado: 5500, devuelto: 3000 },
        { metodoPagoId: YAPE.id, nombre: YAPE.nombre, afectaCaja: false, cobrado: 1800, devuelto: 0 },
      ],
      anulaciones: 1,
      devuelto: 3000,
      ingresosManuales: 1000,
      retirosManuales: 400,
    });
    expect(turno.efectivoInicial + 5500 - 3000 + 1000 - 400).toBe(
      calcularEfectivoEsperado(turno, tickets, movimientos, [EFECTIVO, YAPE]),
    );
  });

  it("con la caja abierta no se muestra: revelaría el esperado (RN-34)", () => {
    expect(() => detallarCierre(turno, tickets, movimientos, [EFECTIVO, YAPE])).toThrow(codigo("INVALID_STATE_TRANSITION"));
  });
});
