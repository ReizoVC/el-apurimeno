import { ClienteSchema, RUTAS } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prepararEntorno, type Entorno } from "./entorno.js";

let e: Entorno;
let cajero: string;

beforeEach(async () => {
  e = await prepararEntorno();
  cajero = await e.login("cajero");
  for (const c of [
    { documento: "70117526", nombre: "Tinco Tica Gabriel" },
    { documento: "41032572", nombre: "José Pérez Ñaupa" },
    { documento: null, nombre: "ÁNGEL QUISPE" },
    { documento: "12345678", nombre: null },
  ]) {
    await e.llamar("POST", RUTAS.clientes, cajero, c);
  }
});
afterEach(() => e.cerrar());

const buscar = async (q: string) =>
  ClienteSchema.array()
    .parse(
      (
        await e.llamar(
          "GET",
          `${RUTAS.clientes}?q=${encodeURIComponent(q)}`,
          cajero,
        )
      ).json(),
    )
    .map((c) => c.nombre ?? c.documento);

describe("Búsqueda de clientes (RF-34)", () => {
  it("cada palabra por separado y en cualquier orden", async () => {
    expect(await buscar("gabriel tinco")).toEqual(["Tinco Tica Gabriel"]);
    expect(await buscar("tica  gab")).toEqual(["Tinco Tica Gabriel"]);
    expect(await buscar("gabriel quispe")).toEqual([]);
  });

  it("sin importar tildes ni mayúsculas, en los dos sentidos", async () => {
    expect(await buscar("perez naupa")).toEqual(["José Pérez Ñaupa"]);
    expect(await buscar("PÉREZ")).toEqual(["José Pérez Ñaupa"]);
    expect(await buscar("angel")).toEqual(["ÁNGEL QUISPE"]);
    expect(await buscar("Ángel")).toEqual(["ÁNGEL QUISPE"]);
  });

  it("por documento parcial, también en clientes sin nombre", async () => {
    expect(await buscar("7011")).toEqual(["Tinco Tica Gabriel"]);
    expect(await buscar("1234")).toEqual(["12345678"]);
  });
});
