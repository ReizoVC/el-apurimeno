import type { LineaComprobante } from "@apurimeno/domain";
import { centrarEnAncho, type ImagenMonocromo } from "./imagen.js";

// Comandos ESC/POS del comprobante para la REDPOS RED-E803 (80 mm, ESC/POS; Planos ADR-05). Funciones puras:
// reciben las líneas que compone el dominio (y el logotipo) y devuelven los bytes exactos a enviar. El envío
// (USB o Bluetooth), la cola y los reintentos van en transporte.ts y cola.ts.

/**
 * Página de códigos para tildes y "ñ" (Planos §13: no asumir UTF-8). PC850 es la opción por defecto: cubre
 * todo el español, incluidas las mayúsculas con tilde, que PC437 no tiene. WPC1252 queda como alternativa si
 * la impresora no responde bien a PC850. Cuál usar se confirma con la hoja de autoprueba de la impresora.
 */
export type PaginaCodigos = "PC850" | "WPC1252";

/** Número de `ESC t n` para cada página, según la tabla estándar de ESC/POS (Epson). */
export const NUMERO_PAGINA_CODIGOS: Readonly<Record<PaginaCodigos, number>> = { PC850: 2, WPC1252: 16 };

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

export const COMANDO = {
  /** ESC @: reinicia la impresora (estilos y página de códigos por defecto). */
  inicializar: [ESC, 0x40],
  /** ESC t n: selecciona la página de códigos. */
  paginaCodigos: (n: number) => [ESC, 0x74, n],
  /**
   * ESC M 0: fuente A (12 × 24 puntos, 48 columnas en 80 mm). ESC @ vuelve a la fuente "de fábrica", que en
   * impresoras de este tipo se puede cambiar desde su utilidad de configuración: se elige de forma explícita.
   */
  fuenteA: [ESC, 0x4d, 0],
  /** ESC a n: alineación de lo que sigue (0 izquierda, 1 centro). Las líneas de texto ya vienen centradas con espacios. */
  alinear: (n: 0 | 1) => [ESC, 0x61, n],
  /** ESC E n: negrita encendida o apagada. */
  negrita: (encendida: boolean) => [ESC, 0x45, encendida ? 1 : 0],
  /** GS ! n: tamaño de carácter. 0x01 = doble alto con ancho normal; 0x00 = normal. */
  tamano: (dobleAlto: boolean) => [GS, 0x21, dobleAlto ? 0x01 : 0x00],
  /** ESC d n: avanza n líneas. Antes del corte, para que el texto pase la cuchilla. */
  avanzarLineas: (n: number) => [ESC, 0x64, n],
  /** ESC J n: avanza n puntos (1/203 de pulgada cada uno, unos 0,125 mm). */
  avanzarPuntos: (n: number) => [ESC, 0x4a, n],
  /** GS V 1: corte parcial (deja una pestaña, el papel no cae). */
  cortarParcial: [GS, 0x56, 0x01],
  /**
   * GS v 0 m xL xH yL yH d…: transmite e imprime una imagen de un bit (modo normal, m = 0). x son los bytes por
   * fila y y las filas; los datos van fila por fila, el bit más alto a la izquierda, 1 = punto negro. La imagen
   * viaja con cada comprobante: ESC @ borra las imágenes descargadas con GS *, y guardarla en la memoria no
   * volátil (FS q, GS ( L) gasta ciclos de escritura de la impresora.
   */
  imagenRaster: (imagen: ImagenMonocromo) => [
    GS, 0x76, 0x30, 0,
    imagen.bytesPorFila & 0xff, imagen.bytesPorFila >> 8,
    imagen.alto & 0xff, imagen.alto >> 8,
    ...imagen.datos,
  ],
} as const;

/** Puntos por línea a 203 ppp (8 puntos por mm): 72 mm útiles en papel de 80 mm, 48 mm en papel de 58 mm. */
export const PUNTOS_POR_LINEA: Readonly<Record<58 | 80, number>> = { 58: 384, 80: 576 };

/**
 * Separación entre el logotipo y el nombre del negocio: una línea (`ESC d 1`). En la RED-E803 (prueba del 09/12/2026)
 * el primer avance en puntos (`ESC J n`) después de la imagen no movía el papel y el nombre salía encima del borde
 * del logotipo; `ESC d 1` dejó el espacio, igual que dos saltos de línea o dos `ESC J`.
 */
export const LINEAS_BAJO_LOGO = 1;

/** Letras del español y signos habituales, fuera de ASCII, en cada página de códigos. */
// prettier-ignore
const TABLAS: Readonly<Record<PaginaCodigos, ReadonlyMap<string, number>>> = {
  PC850: new Map([
    ["á", 0xa0], ["é", 0x82], ["í", 0xa1], ["ó", 0xa2], ["ú", 0xa3],
    ["Á", 0xb5], ["É", 0x90], ["Í", 0xd6], ["Ó", 0xe0], ["Ú", 0xe9],
    ["ñ", 0xa4], ["Ñ", 0xa5], ["ü", 0x81], ["Ü", 0x9a],
    ["¿", 0xa8], ["¡", 0xad], ["°", 0xf8], ["º", 0xa7], ["ª", 0xa6],
  ]),
  WPC1252: new Map([
    ["á", 0xe1], ["é", 0xe9], ["í", 0xed], ["ó", 0xf3], ["ú", 0xfa],
    ["Á", 0xc1], ["É", 0xc9], ["Í", 0xcd], ["Ó", 0xd3], ["Ú", 0xda],
    ["ñ", 0xf1], ["Ñ", 0xd1], ["ü", 0xfc], ["Ü", 0xdc],
    ["¿", 0xbf], ["¡", 0xa1], ["°", 0xb0], ["º", 0xba], ["ª", 0xaa], ["€", 0x80],
  ]),
};

/**
 * Signos tipográficos sin equivalente en la página: se imprimen como su versión ASCII. "…" y "€" (en PC850)
 * ocupan más columnas que el original, así que una línea que ya llenaba el ancho puede pasar a la siguiente.
 */
// prettier-ignore
const SUSTITUTOS: ReadonlyMap<string, string> = new Map([
  ["—", "-"], ["–", "-"], ["‐", "-"],
  ["“", '"'], ["”", '"'], ["«", '"'], ["»", '"'],
  ["‘", "'"], ["’", "'"],
  ["…", "..."],
  ["€", "EUR"],
  [" ", " "],
]);

/**
 * Convierte texto a bytes de la página de códigos. ASCII imprimible pasa tal cual; las letras del español
 * usan su código en la página; los signos tipográficos se sustituyen; una letra con otro acento (p. ej. "ç")
 * pierde el acento; y cualquier otro carácter sale como "?". Los caracteres de control se descartan: un
 * nombre de producto nunca puede colar un comando a la impresora.
 */
export function codificarTexto(texto: string, pagina: PaginaCodigos): number[] {
  const tabla = TABLAS[pagina];
  const bytes: number[] = [];
  for (const caracter of texto) {
    const codigo = caracter.codePointAt(0) ?? 0;
    if (codigo >= 0x20 && codigo <= 0x7e) {
      bytes.push(codigo);
      continue;
    }
    const enTabla = tabla.get(caracter);
    if (enTabla !== undefined) {
      bytes.push(enTabla);
      continue;
    }
    const sustituto = SUSTITUTOS.get(caracter);
    if (sustituto !== undefined) {
      bytes.push(...codificarTexto(sustituto, pagina));
      continue;
    }
    if (codigo < 0x20 || (codigo >= 0x7f && codigo <= 0x9f)) continue;
    const sinAcento = caracter.normalize("NFD").replace(/[̀-ͯ]/g, "");
    bytes.push(/^[\x20-\x7e]$/.test(sinAcento) ? sinAcento.charCodeAt(0) : 0x3f);
  }
  return bytes;
}

/** Lo inverso de `codificarTexto`, para la vista previa: un byte fuera de ASCII y de la tabla se muestra como "?". */
export function decodificarTexto(bytes: Iterable<number>, pagina: PaginaCodigos): string {
  const inversa = new Map([...TABLAS[pagina]].map(([caracter, byte]) => [byte, caracter]));
  let texto = "";
  for (const b of bytes) texto += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : (inversa.get(b) ?? "?");
  return texto;
}

export interface OpcionesEscPos {
  paginaCodigos: PaginaCodigos;
  /** Líneas en blanco antes del corte, para que el final del comprobante pase la cuchilla. */
  lineasAntesDelCorte: number;
  /**
   * Logotipo centrado arriba del nombre del negocio (recursos/, ver README). null: sin logotipo. Tiene que caber
   * en el ancho del papel (`PUNTOS_POR_LINEA`); la cola lo omite si no cabe.
   */
  logo?: ImagenMonocromo | null;
  /** Ancho del papel en puntos (`PUNTOS_POR_LINEA`), para centrar el logotipo. Por defecto, 80 mm. */
  anchoPuntos?: number;
}

export const OPCIONES_ESCPOS_POR_DEFECTO: OpcionesEscPos = { paginaCodigos: "PC850", lineasAntesDelCorte: 4, logo: null };

/**
 * Bytes completos de un comprobante: inicializa, elige la página de códigos y la fuente A, imprime el logotipo
 * centrado (si hay), cada línea con su estilo (y vuelve al normal después), avanza y corta. Cada línea ya viene
 * al ancho del papel desde el dominio; la primera es el nombre del negocio, que queda justo debajo del logotipo.
 */
export function comandosComprobante(
  lineas: readonly LineaComprobante[],
  opciones: OpcionesEscPos = OPCIONES_ESCPOS_POR_DEFECTO,
): Uint8Array {
  const bytes: number[] = [
    ...COMANDO.inicializar,
    ...COMANDO.paginaCodigos(NUMERO_PAGINA_CODIGOS[opciones.paginaCodigos]),
    ...COMANDO.fuenteA,
  ];
  const logo = opciones.logo ?? null;
  if (logo !== null) {
    for (const b of comandosLogo(logo, opciones.anchoPuntos)) bytes.push(b);
  }
  for (const { texto, estilo } of lineas) {
    if (estilo !== "normal") bytes.push(...COMANDO.negrita(true));
    if (estilo === "grande") bytes.push(...COMANDO.tamano(true));
    bytes.push(...codificarTexto(texto, opciones.paginaCodigos));
    if (estilo === "grande") bytes.push(...COMANDO.tamano(false));
    if (estilo !== "normal") bytes.push(...COMANDO.negrita(false));
    bytes.push(LF);
  }
  bytes.push(...COMANDO.avanzarLineas(opciones.lineasAntesDelCorte), ...COMANDO.cortarParcial);
  return Uint8Array.from(bytes);
}

/**
 * Logotipo centrado y la separación hasta el texto. El centrado va dentro de la imagen, que ocupa todo el ancho del
 * papel: la RED-E803 imprimió el logotipo a la izquierda con `ESC a 1` (prueba del 09/12/2026, en el local), porque
 * no aplica la alineación a `GS v 0`. Así sale igual en cualquier impresora, la aplique o no.
 */
export function comandosLogo(logo: ImagenMonocromo, anchoPuntos: number = PUNTOS_POR_LINEA[80]): number[] {
  return [...COMANDO.imagenRaster(centrarEnAncho(logo, anchoPuntos)), ...COMANDO.avanzarLineas(LINEAS_BAJO_LOGO)];
}
