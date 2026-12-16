import { describe, expect, it } from "vitest";
import { motivoSalidaConDeuda } from "../src/index.js";

describe("motivoSalidaConDeuda (decisión 44)", () => {
  it("sin deuda no pide motivo", () => expect(motivoSalidaConDeuda(null, null)).toBeNull());
  it("con deuda exige motivo y lo devuelve limpio", () => {
    expect(() => motivoSalidaConDeuda(4000, "  ")).toThrow("S/ 40.00");
    expect(motivoSalidaConDeuda(4000, " No llegó ")).toBe("No llegó");
  });
});
