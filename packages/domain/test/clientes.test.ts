import { describe, expect, it } from "vitest";
import { crearPrecioEspecial, editarPrecioEspecial, exigirClienteEliminable, exigirIngresoPermitido, quitarVetoCliente, resolverPrecioHabitacion, vetarCliente } from "../src/index.js";
import { contexto, en, habitacion } from "./fixtures.js";

const codigo = (c: string) => expect.objectContaining({ codigo: c });
const datos = { clienteId: "cli-juan", habitacionId: "hab-205", precio: 5000, creadoPorId: "admin" };

describe("RF-16 · alta de precio especial", () => {
  it("crea el precio para la combinación exacta, con autor y momento", () => {
    const p = crearPrecioEspecial(null, datos, contexto(en("10:00")));
    expect(p).toMatchObject({ ...datos, creadoEn: en("10:00") });
    expect(resolverPrecioHabitacion(habitacion(), "cli-juan", [p])).toEqual({ origenPrecio: "PRECIO_ESPECIAL", precio: 5000 });
  });

  it("si ya existe para ese cliente + habitación → CLIENT_ROOM_PRICE_ALREADY_EXISTS", () => {
    const existente = crearPrecioEspecial(null, datos, contexto(en("10:00")));
    expect(() => crearPrecioEspecial(existente, { ...datos, precio: 4500 }, contexto(en("11:00")))).toThrow(
      codigo("CLIENT_ROOM_PRICE_ALREADY_EXISTS"),
    );
  });

  it("el precio es un entero de céntimos no negativo (RN-37); cero se permite", () => {
    expect(crearPrecioEspecial(null, { ...datos, precio: 0 }, contexto(en("10:00"))).precio).toBe(0);
    expect(() => crearPrecioEspecial(null, { ...datos, precio: 12.5 }, contexto(en("10:00")))).toThrow(RangeError);
  });
});

describe("RF-18 · edición de precio especial", () => {
  it("cambia solo el monto; autor y fecha de alta se conservan", () => {
    const p = crearPrecioEspecial(null, datos, contexto(en("10:00")));
    expect(editarPrecioEspecial(p, 4000)).toEqual({ ...p, precio: 4000 });
  });

  it("rechaza un monto negativo", () => {
    const p = crearPrecioEspecial(null, datos, contexto(en("10:00")));
    expect(() => editarPrecioEspecial(p, -1)).toThrow(RangeError);
  });
});

describe("Clientes vetados (decisión 35)", () => {
  const ana = { id: "cli-ana", documento: "12345678", nombre: "Ana", veto: null };

  it("vetar guarda el motivo limpio, quién y cuándo; sin motivo no se puede", () => {
    expect(vetarCliente(ana, " Rompió la TV ", "admin-1", "2026-12-12T18:00:00.000Z").veto).toEqual({
      motivo: "Rompió la TV",
      vetadoEn: "2026-12-12T18:00:00.000Z",
      vetadoPorId: "admin-1",
    });
    expect(() => vetarCliente(ana, "  ", "admin-1", "2026-12-12T18:00:00.000Z")).toThrow(expect.objectContaining({ codigo: "REASON_REQUIRED" }));
  });

  it("quitar el veto pide motivo y que esté vetado", () => {
    const vetada = vetarCliente(ana, "Rompió la TV", "admin-1", "2026-12-12T18:00:00.000Z");
    expect(quitarVetoCliente(vetada, "Pagó el daño")).toEqual({ cliente: ana, motivo: "Pagó el daño" });
    expect(() => quitarVetoCliente(vetada, "")).toThrow(expect.objectContaining({ codigo: "REASON_REQUIRED" }));
    expect(() => quitarVetoCliente(ana, "x")).toThrow(expect.objectContaining({ codigo: "INVALID_STATE_TRANSITION" }));
  });

  it("un vetado solo entra con código; los demás, siempre", () => {
    const vetada = vetarCliente(ana, "Rompió la TV", "admin-1", "2026-12-12T18:00:00.000Z");
    expect(() => exigirIngresoPermitido(vetada, false)).toThrow(expect.objectContaining({ codigo: "CLIENT_BANNED", message: expect.stringContaining("Rompió la TV") }));
    expect(() => exigirIngresoPermitido(vetada, true)).not.toThrow();
    expect(() => exigirIngresoPermitido(ana, false)).not.toThrow();
    // Decisión 43: sin cliente no hay ingreso, ni siquiera con un código.
    expect(() => exigirIngresoPermitido(null, false)).toThrow(expect.objectContaining({ codigo: "CLIENT_REQUIRED" }));
    expect(() => exigirIngresoPermitido(null, true)).toThrow(expect.objectContaining({ codigo: "CLIENT_REQUIRED" }));
  });
});

describe("exigirClienteEliminable (decisión 36)", () => {
  it("sin alquileres devuelve el motivo limpio; con alquileres o sin motivo, no", () => {
    expect(exigirClienteEliminable(0, "  Registrado para probar ")).toBe("Registrado para probar");
    expect(() => exigirClienteEliminable(0, " ")).toThrow(expect.objectContaining({ codigo: "REASON_REQUIRED" }));
    expect(() => exigirClienteEliminable(2, "x")).toThrow(expect.objectContaining({ codigo: "CLIENT_HAS_RENTALS", message: expect.stringContaining("2 alquileres") }));
  });
});
