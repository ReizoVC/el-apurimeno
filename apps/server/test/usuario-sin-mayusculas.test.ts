import { RUTAS, UsuarioSchema } from "@apurimeno/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ID_RANGO } from "../src/semilla.js";
import { CONTRASENA, prepararEntorno, ruta, type Entorno } from "./entorno.js";

let e: Entorno;
let admin: string;

beforeEach(async () => {
  e = await prepararEntorno();
  await e.crearUsuario("Balvina", [ID_RANGO.ADMINISTRADOR]);
  admin = await e.login("Balvina");
});
afterEach(() => e.cerrar());

const entrar = (nombreUsuario: string, contrasena = CONTRASENA) =>
  e.app.inject({ method: "POST", url: RUTAS.login, payload: { nombreUsuario, contrasena } });

describe("Usuario sin distinguir mayúsculas (decisión 41)", () => {
  it("entra con el usuario en minúsculas, en mayúsculas o con espacios a los lados", async () => {
    for (const nombre of ["balvina", "BALVINA", "  Balvina "]) {
      const r = await entrar(nombre);
      expect(r.statusCode, nombre).toBe(200);
      expect(r.json().usuario.nombreUsuario).toBe("Balvina");
    }
  });

  it("la contraseña sí distingue mayúsculas", async () => {
    expect((await entrar("balvina", CONTRASENA.toUpperCase())).statusCode).toBe(401);
  });

  it("no deja crear una cuenta que solo cambia en mayúsculas", async () => {
    const r = await e.llamar("POST", RUTAS.usuarios, admin, { nombreUsuario: "CAJERO", contrasena: "clave-segura-1", rangoIds: [ID_RANGO.CAJERO] });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toMatchObject({ codigo: "VALIDACION" });
  });

  it("no deja renombrar a otra cuenta con mayúsculas distintas, pero sí cambiar las del propio nombre", async () => {
    const maria = UsuarioSchema.parse(
      (await e.llamar("POST", RUTAS.usuarios, admin, { nombreUsuario: "maria", contrasena: "clave-segura-1", rangoIds: [ID_RANGO.CAJERO] })).json(),
    );
    const choca = await e.llamar("PUT", ruta(RUTAS.usuario, maria.id), admin, { nombreUsuario: "Cajero", activo: true, rangoIds: [ID_RANGO.CAJERO] });
    expect(choca.json()).toMatchObject({ codigo: "VALIDACION" });
    const propio = await e.llamar("PUT", ruta(RUTAS.usuario, maria.id), admin, { nombreUsuario: "Maria", activo: true, rangoIds: [ID_RANGO.CAJERO] });
    expect(propio.statusCode).toBe(200);
    expect((await entrar("MARIA", "clave-segura-1")).statusCode).toBe(200);
  });
});
