import type {
  ConfiguracionImpresora,
  DatosComprobante,
  MetodoPago,
  Pago,
  Ticket,
} from "@apurimeno/contracts";
import { ms } from "./interno.js";
import { MILESIMAS_POR_UNIDAD } from "@apurimeno/contracts";
import { cantidad, fechaHora, soles } from "@apurimeno/formato";

// Contenido del comprobante impreso (§13, RN-38, RN-39, RF-44, RF-55): texto plano en líneas del ancho del
// papel. Convertirlo a comandos ESC/POS y enviarlo a la impresora es trabajo del servidor (ADR-05).

/** Columnas de texto por ancho de papel: 48 en 80 mm (la REDPOS RED-E803), 32 en 58 mm. */
export function columnasPorAncho(
  anchoPapelMm: ConfiguracionImpresora["anchoPapelMm"],
): number {
  return anchoPapelMm === 80 ? 48 : 32;
}

/**
 * Parte un texto en líneas de `ancho` columnas, por palabras; corta una palabra que no quepa sola.
 * La sangría inicial del texto se conserva en la primera línea.
 */
function envolver(texto: string, ancho: number): string[] {
  const lineas: string[] = [];
  let actual = /^\s*/.exec(texto)?.[0] ?? "";
  for (const palabra of texto.split(/\s+/).filter((p) => p !== "")) {
    let resto = palabra;
    while (resto.length > ancho) {
      if (actual.trim() !== "") lineas.push(actual);
      lineas.push(resto.slice(0, ancho));
      resto = resto.slice(ancho);
      actual = "";
    }
    if (actual.trim() === "") actual += resto;
    else if (actual.length + 1 + resto.length <= ancho)
      actual = `${actual} ${resto}`;
    else {
      lineas.push(actual);
      actual = resto;
    }
  }
  if (actual.trim() !== "") lineas.push(actual);
  return lineas;
}

function centrar(texto: string, ancho: number): string[] {
  return envolver(texto, ancho).map(
    (l) => " ".repeat(Math.floor((ancho - l.length) / 2)) + l,
  );
}

/** Texto a la izquierda y monto a la derecha; si no caben juntos, el monto va en la línea siguiente. */
function fila(izquierda: string, derecha: string, ancho: number): string[] {
  const partes = envolver(izquierda, ancho);
  const ultima = partes.pop() ?? "";
  if (ultima.length + 1 + derecha.length <= ancho) {
    return [
      ...partes,
      ultima + " ".repeat(ancho - ultima.length - derecha.length) + derecha,
    ];
  }
  return [...partes, ultima, derecha.padStart(ancho)];
}

export interface OpcionesComprobante {
  datos: DatosComprobante;
  anchoPapelMm: ConfiguracionImpresora["anchoPapelMm"];
  metodosPago: readonly MetodoPago[];
  /** Reimpresión: el comprobante lo dice de forma visible (RF-44). */
  esCopia: boolean;
  /**
   * Instancia de capacitación: todo comprobante lo dice de forma visible, como la copia, para que ninguno se
   * confunda con uno real. Por defecto, no.
   */
  esCapacitacion?: boolean;
  /**
   * Número de la habitación del ticket: la del alquiler (ingreso u hora adicional) o la de una venta asociada a una
   * habitación (RN-24). Sale debajo del número de ticket. null o sin dar: el ticket no tiene habitación.
   */
  habitacion?: string | null;
}

/**
 * Cómo se destaca una línea al imprimirla: `negrita`, o `grande` (negrita a doble alto, que no cambia el
 * ancho y conserva el centrado). El comprobante en texto plano la ignora.
 */
export type EstiloLineaComprobante = "normal" | "negrita" | "grande";

export interface LineaComprobante {
  texto: string;
  estilo: EstiloLineaComprobante;
}

/**
 * Compone el comprobante de un ticket, línea por línea y con el estilo de cada una. Solo usa datos del ticket y
 * de la configuración: nunca el nombre ni el documento del cliente (RN-38). Siempre termina con la leyenda
 * configurada, que declara que no es un documento tributario, y no usa series ni términos de comprobantes
 * fiscales (RN-39): el número es el correlativo interno, sin serie.
 *
 * Con varios tickets (decisión 37 de contracts: ingreso con productos), compone un solo comprobante: los números de
 * todos, sus líneas en orden, un total y los pagos juntados por método, como los vio el cliente.
 */
export function componerLineasComprobante(
  tickets: Ticket | readonly Ticket[],
  opciones: OpcionesComprobante,
): LineaComprobante[] {
  const lista: readonly Ticket[] = Array.isArray(tickets) ? tickets : [tickets as Ticket];
  const ticket = lista[0];
  if (ticket === undefined) throw new RangeError("El comprobante necesita al menos un ticket.");
  const ancho = columnasPorAncho(opciones.anchoPapelMm);
  const separador = "-".repeat(ancho);
  const nombreMetodo = new Map(
    opciones.metodosPago.map((m) => [m.id, m.nombre]),
  );
  const lineas: LineaComprobante[] = [];
  const agregar = (
    textos: string[],
    estilo: EstiloLineaComprobante = "normal",
  ) => {
    for (const texto of textos) lineas.push({ texto, estilo });
  };

  agregar(centrar(opciones.datos.nombreNegocio, ancho), "negrita");
  if (opciones.datos.datosAdicionales !== null)
    agregar(centrar(opciones.datos.datosAdicionales, ancho));
  agregar([separador]);
  if (opciones.esCapacitacion === true)
    agregar(centrar("*** CAPACITACIÓN ***", ancho), "grande");
  if (opciones.esCopia) agregar(centrar("*** COPIA ***", ancho), "grande");
  if (ticket.tipo === "COMPENSATORIO")
    agregar(centrar("ANULACIÓN DE UN COBRO ANTERIOR", ancho), "negrita");
  if (ticket.estado === "ANULADO")
    agregar(centrar("*** ANULADO ***", ancho), "grande");
  agregar(
    fila(
      lista.length === 1
        ? `Ticket ${ticket.numero}`
        : `Tickets ${lista.map((t) => t.numero).join(" y ")}`,
      fechaHora(new Date(ms(ticket.creadoEn))),
      ancho,
    ),
  );
  if (opciones.habitacion != null)
    agregar(envolver(`Habitación ${opciones.habitacion}`, ancho), "negrita");
  agregar([separador]);

  for (const linea of lista.flatMap((t) => t.lineas)) {
    agregar(fila(linea.descripcion, soles(linea.importe), ancho));
    // En milésimas (decisión 31 de contracts): una sola unidad no lleva el detalle.
    if (linea.cantidad !== MILESIMAS_POR_UNIDAD)
      agregar([`  ${cantidad(linea.cantidad)} x ${soles(linea.precioUnitario)}`]);
  }
  agregar([separador]);
  agregar(
    fila("TOTAL", soles(lista.reduce((suma, t) => suma + t.total, 0)), ancho),
    "negrita",
  );
  for (const pago of juntarPagos(lista.flatMap((t) => t.pagos))) {
    agregar(
      fila(
        nombreMetodo.get(pago.metodoPagoId) ?? "Otro medio",
        soles(pago.monto),
        ancho,
      ),
    );
    if (pago.montoRecibido !== null)
      agregar(fila("  Recibido", soles(pago.montoRecibido), ancho));
    if (pago.vuelto !== null && pago.vuelto !== 0)
      agregar(fila("  Vuelto", soles(pago.vuelto), ancho));
    if (pago.referencia !== null)
      agregar(envolver(`  Op. ${pago.referencia}`, ancho));
  }
  agregar([separador]);
  // Siempre al pie, sea cual sea la configuración: el texto es editable, pero no se puede omitir (RN-39).
  agregar(centrar(opciones.datos.leyenda, ancho));
  return lineas;
}

/** Un pago partido entre tickets (decisión 37) se muestra como uno: mismo método y misma referencia. */
function juntarPagos(pagos: readonly Pago[]): Pago[] {
  const juntos: Pago[] = [];
  for (const pago of pagos) {
    const igual = juntos.find(
      (p) =>
        p.metodoPagoId === pago.metodoPagoId &&
        p.referencia === pago.referencia &&
        (p.montoRecibido === null) === (pago.montoRecibido === null),
    );
    if (igual === undefined) {
      juntos.push({ ...pago });
      continue;
    }
    igual.monto += pago.monto;
    if (igual.montoRecibido !== null && pago.montoRecibido !== null)
      igual.montoRecibido += pago.montoRecibido;
    if (igual.vuelto !== null && pago.vuelto !== null)
      igual.vuelto += pago.vuelto;
  }
  return juntos;
}

/** El comprobante como texto plano: lo que devuelve la API para mostrarlo en pantalla. */
export function componerComprobante(
  ticket: Ticket | readonly Ticket[],
  opciones: OpcionesComprobante,
): string[] {
  return componerLineasComprobante(ticket, opciones).map((l) => l.texto);
}
