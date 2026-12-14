import type { Transaccion } from "./db.js";

// Decisión 41 de contracts: el nombre de usuario no distingue mayúsculas ni minúsculas. "balvina" entra a la cuenta
// "Balvina", y no se pueden tener dos cuentas cuyo nombre solo cambie en eso. Las contraseñas sí las distinguen.

/** Forma de comparar nombres de usuario: sin espacios a los lados y en minúsculas. */
export function claveNombreUsuario(nombre: string): string {
  return nombre.normalize("NFC").trim().toLocaleLowerCase("es");
}

/** Ids de las cuentas cuyo nombre es el mismo que `nombre` sin importar mayúsculas. Son pocas cuentas: se comparan todas. */
export async function idsConNombre(db: Pick<Transaccion, "usuario">, nombre: string): Promise<string[]> {
  const clave = claveNombreUsuario(nombre);
  const filas = await db.usuario.findMany({ select: { id: true, nombreUsuario: true } });
  return filas.filter((f) => claveNombreUsuario(f.nombreUsuario) === clave).map((f) => f.id);
}
