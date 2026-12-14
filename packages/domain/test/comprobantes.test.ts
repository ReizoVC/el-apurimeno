import {
  PATRONES_FISCALES_PROHIBIDOS,
  type DatosComprobante,
} from "@apurimeno/contracts";
import { describe, expect, it } from "vitest";
import {
  anularTicket,
  armarTicketCobro,
  componerComprobante,
  componerLineasComprobante,
  cotizarVenta,
  pagoEnEfectivo,
  pagoSinVuelto,
} from "../src/index.js";
import {
  EFECTIVO,
  YAPE,
  contexto,
  en,
  producto,
  turnoAbierto,
} from "./fixtures.js";

const datos: DatosComprobante = {
  nombreNegocio: "El Apurimeño",
  datosAdicionales: "Av. Siempre Viva 123",
  leyenda: "Documento interno sin valor tributario.",
};
const opciones = {
  datos,
  anchoPapelMm: 80 as const,
  metodosPago: [EFECTIVO, YAPE],
  esCopia: false,
};

function venta() {
  return armarTicketCobro(
    {
      numero: 123,
      origen: "VENTA_TIENDA",
      turno: turnoAbierto(),
      alquilerId: null,
      habitacionReferenciaId: null,
      cotizacion: cotizarVenta([{ producto: producto(), cantidad: 2000 }], false),
      pagos: [pagoEnEfectivo(EFECTIVO.id, 700, 1000)],
      creadoPorId: "cajero-1",
    },
    contexto(en("14:05")),
  );
}

describe("Comprobante impreso (RN-38, RN-39, RF-44, RF-55)", () => {
  it("con habitación (alquiler o venta asociada): una línea en negrita debajo del número de ticket", () => {
    const lineas = componerLineasComprobante(venta(), { ...opciones, habitacion: "205" });
    const i = lineas.findIndex((l) => l.texto.startsWith("Ticket 123"));
    expect(lineas[i + 1]).toEqual({ texto: "Habitación 205", estilo: "negrita" });
    expect(componerComprobante(venta(), opciones).join("\n")).not.toContain("Habitación");
  });

  it("80 mm: 48 columnas, con negocio, número interno, fecha en Lima, líneas, total, pago y vuelto", () => {
    const texto = componerComprobante(venta(), opciones);
    expect(texto.every((l) => l.length <= 48)).toBe(true);
    expect(texto).toMatchInlineSnapshot(`
      [
        "                  El Apurimeño",
        "              Av. Siempre Viva 123",
        "------------------------------------------------",
        "Ticket 123                     23/09/2026, 09:05",
        "------------------------------------------------",
        "Gaseosa                                  S/ 7.00",
        "  2 x S/ 3.50",
        "------------------------------------------------",
        "TOTAL                                    S/ 7.00",
        "Efectivo                                 S/ 7.00",
        "  Recibido                              S/ 10.00",
        "  Vuelto                                 S/ 3.00",
        "------------------------------------------------",
        "    Documento interno sin valor tributario.",
      ]
    `);
  });

  it("un producto por metro lleva la unidad en la línea y la cantidad con decimales (decisión 31 de contracts)", () => {
    const cable = producto({ id: "prod-cable", nombre: "Cable mellizo", unidad: "METRO", precioPublico: 300 });
    const ticket = armarTicketCobro(
      {
        numero: 124,
        origen: "VENTA_TIENDA",
        turno: turnoAbierto(),
        alquilerId: null,
        habitacionReferenciaId: null,
        cotizacion: cotizarVenta([{ producto: cable, cantidad: 2500 }, { producto: producto(), cantidad: 1000 }], false),
        pagos: [pagoSinVuelto(YAPE.id, 1100, null)],
        creadoPorId: "cajero-1",
      },
      contexto(en("14:05")),
    );
    const texto = componerComprobante(ticket, opciones);
    expect(texto).toContain("Cable mellizo (m)                        S/ 7.50");
    expect(texto).toContain("  2.5 x S/ 3.00");
    // Una sola unidad no lleva el detalle de cantidad.
    expect(texto.join("\n")).not.toContain("1 x S/ 3.50");
  });

  it("la reimpresión dice COPIA de forma visible (RF-44)", () => {
    const texto = componerComprobante(venta(), { ...opciones, esCopia: true });
    expect(texto).toContain("                 *** COPIA ***");
    expect(componerComprobante(venta(), opciones).join("\n")).not.toContain(
      "COPIA",
    );
  });

  it("siempre termina con la leyenda configurada y no usa términos ni series fiscales (RN-39)", () => {
    const sinDatos = componerComprobante(venta(), {
      ...opciones,
      datos: { ...datos, datosAdicionales: null },
    });
    expect(sinDatos.at(-1)?.trim()).toBe("Documento interno sin valor tributario.");
    const reformulada = componerComprobante(venta(), {
      ...opciones,
      datos: { ...datos, leyenda: "Comprobante interno, no válido como documento tributario." },
    });
    expect(reformulada.slice(-2).map((l) => l.trim())).toEqual(["Comprobante interno, no válido como documento", "tributario."]);
    const texto = sinDatos.join("\n");
    expect(PATRONES_FISCALES_PROHIBIDOS.some((p) => p.test(texto))).toBe(false);
  });

  it("58 mm: 32 columnas; los textos largos se parten sin pasarse del ancho", () => {
    const largo = {
      nombreNegocio: "Hospedaje El Apurimeño de la Avenida Principal",
      datosAdicionales: null,
      leyenda: datos.leyenda,
    };
    const texto = componerComprobante(venta(), {
      ...opciones,
      datos: largo,
      anchoPapelMm: 58,
    });
    expect(texto.every((l) => l.length <= 32)).toBe(true);
    expect(texto.slice(0, 2).map((l) => l.trim())).toEqual([
      "Hospedaje El Apurimeño de la",
      "Avenida Principal",
    ]);
  });

  it("un ticket anulado y su compensatorio lo indican; el número de operación sale, el cliente nunca (RN-38)", () => {
    const conYape = armarTicketCobro(
      {
        numero: 124,
        origen: "VENTA_TIENDA",
        turno: turnoAbierto(),
        alquilerId: null,
        habitacionReferenciaId: null,
        cotizacion: cotizarVenta(
          [{ producto: producto(), cantidad: 1000 }],
          false,
        ),
        pagos: [pagoSinVuelto(YAPE.id, 350, "0001")],
        creadoPorId: "cajero-1",
      },
      contexto(en("14:10")),
    );
    const { original, compensatorio } = anularTicket(
      {
        ticket: conYape,
        numero: 125,
        turno: turnoAbierto(),
        motivo: "error",
        usuario: { id: "admin", permisos: ["tickets.void"] },
        autorizacion: null,
      },
      contexto(en("14:20")),
    );
    expect(componerComprobante(original, opciones)).toContain(
      "                *** ANULADO ***",
    );
    const devolucion = componerComprobante(compensatorio, opciones);
    expect(devolucion).toContain("         ANULACIÓN DE UN COBRO ANTERIOR");
    expect(
      devolucion.some((l) => l.endsWith("-S/ 3.50") && l.startsWith("TOTAL")),
    ).toBe(true);
    expect(componerComprobante(conYape, opciones)).toContain("  Op. 0001");
  });

  it("en capacitación, todo comprobante dice CAPACITACIÓN en grande, antes de COPIA si es reimpresión", () => {
    const original = componerLineasComprobante(venta(), {
      ...opciones,
      esCapacitacion: true,
    });
    expect(
      original.filter((l) => l.estilo === "grande").map((l) => l.texto.trim()),
    ).toEqual(["*** CAPACITACIÓN ***"]);
    const copia = componerLineasComprobante(venta(), {
      ...opciones,
      esCopia: true,
      esCapacitacion: true,
    });
    expect(
      copia.filter((l) => l.estilo === "grande").map((l) => l.texto.trim()),
    ).toEqual(["*** CAPACITACIÓN ***", "*** COPIA ***"]);
    expect(componerComprobante(venta(), opciones).join("\n")).not.toContain(
      "CAPACITACIÓN",
    );
  });

  it("estilos para la impresora: negocio y total en negrita, COPIA y ANULADO en grande; el resto normal", () => {
    const lineas = componerLineasComprobante(venta(), {
      ...opciones,
      esCopia: true,
    });
    const destacadas = lineas
      .filter((l) => l.estilo !== "normal")
      .map((l) => [l.texto.trim(), l.estilo]);
    expect(destacadas).toEqual([
      ["El Apurimeño", "negrita"],
      ["*** COPIA ***", "grande"],
      ["TOTAL                                    S/ 7.00", "negrita"],
    ]);
  });
});

describe("Comprobante combinado de un ingreso con productos (decisión 37)", () => {
  it("lleva los dos números, todas las líneas, un total y el pago en efectivo juntado", () => {
    const a = venta();
    const b = { ...venta(), numero: 124, total: 700 };
    // El pago partido: 700 de 700 en el primero, y 700 con 1300 recibidos (vuelto 600) en el segundo.
    const primero = { ...a, pagos: [{ ...a.pagos[0]!, monto: 700, montoRecibido: 700, vuelto: 0 }] };
    const segundo = { ...b, pagos: [{ ...b.pagos[0]!, monto: 700, montoRecibido: 1300, vuelto: 600 }] };
    const texto = componerComprobante([primero, segundo], opciones).join("\n");
    expect(texto).toContain("Tickets 123 y 124");
    expect(texto).toMatch(/TOTAL\s+S\/ 14\.00/);
    expect(texto).toMatch(/Efectivo\s+S\/ 14\.00/);
    expect(texto).toMatch(/Recibido\s+S\/ 20\.00/);
    expect(texto).toMatch(/Vuelto\s+S\/ 6\.00/);
    expect(texto.match(/Efectivo/g)).toHaveLength(1);
  });
});
