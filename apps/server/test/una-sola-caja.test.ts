import { RUTAS } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prepararEntorno, ruta, type Entorno } from "./entorno.js";

let e: Entorno;
let cajero: string;
let admin: string;

beforeEach(async () => {
  e = await prepararEntorno();
  cajero = await e.login("cajero");
  admin = await e.login("admin");
});
afterEach(() => e.cerrar());

const abrir = (token: string) => e.llamar("POST", RUTAS.abrirTurno, token, { efectivoInicial: 5000 });
const abiertos = () => e.prisma.turno.count({ where: { estado: "ABIERTO" } });

describe("Una sola caja abierta a la vez (decisión 42)", () => {
  it("no deja abrir otra mientras una siga abierta, y dice de quién es", async () => {
    expect((await abrir(cajero)).statusCode).toBe(201);
    const r = await abrir(admin);
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ codigo: "INVALID_STATE_TRANSITION" });
    expect(r.json().mensaje).toContain("La caja de cajero sigue abierta");
    expect(await abiertos()).toBe(1);
  });

  it("al cerrarla, otra persona ya puede abrir la suya", async () => {
    await abrir(cajero);
    const cierre = await e.llamar("POST", RUTAS.cerrarTurno, cajero, { efectivoContado: 5000, comentario: null, codigoAutorizacion: null });
    expect(cierre.statusCode, cierre.body).toBe(200);
    expect((await abrir(admin)).statusCode).toBe(201);
  });

  it("el cierre forzado también la libera", async () => {
    const id = (await abrir(cajero)).json().id as string;
    const forzado = await e.llamar("POST", ruta(RUTAS.forzarCierreTurno, id), admin, { efectivoContado: 5000, comentario: "se fue sin cerrar" });
    expect(forzado.statusCode, forzado.body).toBe(200);
    expect((await abrir(admin)).statusCode).toBe(201);
  });

  it("dos personas a la vez: solo una la abre", async () => {
    const estados = (await Promise.all([abrir(cajero), abrir(admin)])).map((r) => r.statusCode);
    expect(estados.sort()).toEqual([201, 422]);
    expect(await abiertos()).toBe(1);
  });
});
