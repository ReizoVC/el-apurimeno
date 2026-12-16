import { PrecioEspecialClienteSchema, type Centimos, type Cliente, type Id, type PrecioEspecialCliente } from "@apurimeno/contracts";
import { ErrorNegocio } from "./errores.js";
import { asegurarCentimos, motivoRequerido } from "./interno.js";
import type { Contexto } from "./tickets.js";

export interface DatosPrecioEspecial {
  clienteId: Id;
  habitacionId: Id;
  precio: Centimos;
  creadoPorId: Id;
}

/**
 * Alta de un precio especial (RF-16, RN-14 a RN-16). Uno solo por cliente + habitación: si ya existe,
 * se edita el existente en lugar de crear otro. `existente` es el precio actual de esa combinación, si lo hay;
 * la base de datos lo garantiza además con un índice único, por si dos altas llegan a la vez.
 */
export function crearPrecioEspecial(
  existente: PrecioEspecialCliente | null,
  datos: DatosPrecioEspecial,
  ctx: Contexto,
): PrecioEspecialCliente {
  if (existente !== null) throw new ErrorNegocio("CLIENT_ROOM_PRICE_ALREADY_EXISTS");
  asegurarCentimos(datos.precio, "precio");
  return PrecioEspecialClienteSchema.parse({ id: ctx.generarId(), ...datos, creadoEn: ctx.ahora });
}

/** Edición del monto (RF-18). Autor y fecha de alta se conservan; quién lo editó queda en la auditoría. */
export function editarPrecioEspecial(precioEspecial: PrecioEspecialCliente, precio: Centimos): PrecioEspecialCliente {
  asegurarCentimos(precio, "precio");
  return { ...precioEspecial, precio };
}

/**
 * Vetar a un cliente (decisión 35): con motivo, que queda en el cliente y en la auditoría. Vetarlo otra vez reemplaza
 * el motivo. Que quien lo pide tenga `client_pricing.manage` lo verifica quien llama.
 */
export function vetarCliente(cliente: Cliente, motivo: string, vetadoPorId: Id, ahora: string): Cliente {
  return { ...cliente, veto: { motivo: motivoRequerido(motivo), vetadoEn: ahora, vetadoPorId } };
}

/** Quitar el veto (decisión 35): también con motivo, que va a la auditoría. */
export function quitarVetoCliente(cliente: Cliente, motivo: string): { cliente: Cliente; motivo: string } {
  if (cliente.veto === null) throw new ErrorNegocio("INVALID_STATE_TRANSITION", "El cliente no está vetado.");
  return { cliente: { ...cliente, veto: null }, motivo: motivoRequerido(motivo) };
}

/**
 * Eliminar un cliente (decisión 36): solo si no tiene alquileres, que son parte del historial y de los reportes.
 * Devuelve el motivo, obligatorio, que va a la auditoría.
 */
export function exigirClienteEliminable(alquileres: number, motivo: string): string {
  if (alquileres > 0) {
    throw new ErrorNegocio("CLIENT_HAS_RENTALS", `Este cliente tiene ${alquileres} alquiler${alquileres === 1 ? "" : "es"} registrado${alquileres === 1 ? "" : "s"} y no se puede eliminar. Si no debe volver a entrar, vételo.`);
  }
  return motivoRequerido(motivo);
}

/**
 * Nadie ingresa sin identificarse, con DNI o nombre (decisión 43), y un cliente vetado no entra sin un código de autorización (decisión 35). `traeCodigo`: el ingreso trae uno; que sea
 * válido lo comprueba `validarCodigoAutorizacion`.
 */
export function exigirIngresoPermitido(cliente: Cliente | null, traeCodigo: boolean): void {
  if (cliente === null) throw new ErrorNegocio("CLIENT_REQUIRED");
  if (cliente.veto === null || traeCodigo) return;
  throw new ErrorNegocio("CLIENT_BANNED", `Este cliente está vetado (${cliente.veto.motivo}). Solo puede entrar con un código de autorización de un Administrador.`);
}
