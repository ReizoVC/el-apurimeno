import { readFileSync } from "node:fs";
import { MENSAJE_FALLA_IMPRESORA } from "@apurimeno/contracts";
import { causaDeError } from "../impresion/estado.js";
import { conReintentos, leerDestinoImpresora, transporteDesdeDestino } from "../impresion/transporte.js";

// Envía un archivo de bytes ESC/POS a la impresora de IMPRESORA_DISPOSITIVO (apps/server/.env), con la misma
// revisión de estado y los mismos reintentos que los comprobantes. Para la prueba con la impresora conectada:
//   pnpm enviar-impresora prueba.bin
//   pnpm enviar-impresora --estado           solo lee el estado, no imprime nada

const soloEstado = process.argv.includes("--estado");
const archivo = process.argv.slice(2).find((a) => a !== "--estado");
if (!soloEstado && archivo === undefined) {
  console.error("Uso: pnpm enviar-impresora <archivo.bin> | --estado");
  process.exit(1);
}
const destino = leerDestinoImpresora(process.env["IMPRESORA_DISPOSITIVO"]);
if (destino === null) {
  console.error("IMPRESORA_DISPOSITIVO está vacío en apps/server/.env (pnpm buscar-impresora sugiere el valor).");
  process.exit(1);
}
const transporte = transporteDesdeDestino(destino);
// Al comprobar, "sin respuesta" no es "lista": en el local, un adaptador USB-serie que no era la impresora salía
// "lista para imprimir" porque nadie contestaba el estado.
const MENSAJE_COMPROBACION = {
  contesta: "lista para imprimir (contestó el estado).",
  "sin respuesta":
    "se abrió, pero nadie contestó el estado. O ese dispositivo no es la impresora, o no tiene canal de vuelta " +
    "(imprime igual, sin avisos de papel ni tapa). Confirmar con la página de prueba.",
  "no aplica": "lista (este destino no informa el estado de la impresora).",
} as const;
try {
  if (soloEstado) console.log(`${transporte.descripcion}: ${MENSAJE_COMPROBACION[await transporte.comprobar()]}`);
  else {
    const bytes = readFileSync(archivo ?? "");
    await conReintentos(
      () => transporte.enviar(bytes),
      undefined,
      undefined,
      (err, espera) => console.error(`Sin conexión (${err instanceof Error ? err.message : String(err)}); nuevo intento en ${espera / 1000} s…`),
    );
  }
  if (!soloEstado) console.log(`Enviado a ${transporte.descripcion}.`);
} catch (err) {
  console.error(`${transporte.descripcion}: ${MENSAJE_FALLA_IMPRESORA[causaDeError(err)]}`);
  console.error(`Detalle: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
