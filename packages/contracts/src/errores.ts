import { z } from "zod";

/**
 * Códigos de error de negocio que el SRS declara estables (§24.2).
 * Se conservan en inglés, textuales, tal como los nombra la sección 16.
 * Los últimos los definió el proyecto: el SRS no los nombra (README de contracts, decisiones 19 y 31).
 */
export const CodigoErrorNegocioSchema = z.enum([
  "ROOM_NOT_AVAILABLE",
  "PAYMENT_INSUFFICIENT",
  "OVERTIME_UNRESOLVED",
  "REASON_REQUIRED",
  "CLIENT_ROOM_PRICE_ALREADY_EXISTS",
  "ADJUSTMENT_BELOW_MINIMUM",
  "INSUFFICIENT_STOCK",
  "TICKET_ALREADY_VOIDED",
  // Decisión 35: el cliente está vetado y el ingreso no trae un código de autorización.
  "CLIENT_BANNED",
  // Decisión 43: el ingreso no identifica al cliente.
  "CLIENT_REQUIRED",
  "AUTH_CODE_INVALID",
  // Decisión 36: un cliente con alquileres no se elimina (son parte del historial).
  "CLIENT_HAS_RENTALS",
  // RN-32: ningún cobro sin turno de caja abierto.
  "SHIFT_NOT_OPEN",
  // CU-05, CU-06: la operación exige un alquiler en estado ABIERTO.
  "RENTAL_NOT_OPEN",
  // §20, §32: el cambio de estado no está permitido desde el estado actual.
  "INVALID_STATE_TRANSITION",
  // CU-23: un usuario no puede desactivarse ni quitarse users.manage a sí mismo.
  "SELF_LOCKOUT_FORBIDDEN",
  // Decisión 31: la cantidad no corresponde a la unidad del producto (p. ej. 2,5 de algo que se vende por unidad).
  "INVALID_QUANTITY",
]);
export type CodigoErrorNegocio = z.infer<typeof CodigoErrorNegocioSchema>;
export const CodigoErrorNegocio = CodigoErrorNegocioSchema.enum;

/** Mensaje base para el personal (§24.1: lenguaje comprensible), igual en los tres frontends. */
export const MENSAJE_ERROR_NEGOCIO: Readonly<Record<CodigoErrorNegocio, string>> = {
  ROOM_NOT_AVAILABLE: "La habitación ya no está disponible.",
  PAYMENT_INSUFFICIENT: "El monto recibido no cubre el total.",
  OVERTIME_UNRESOLVED:
    "El alquiler está en sobretiempo: cobre la hora adicional o registre la salida sin pago.",
  REASON_REQUIRED: "Debe indicar un motivo.",
  CLIENT_ROOM_PRICE_ALREADY_EXISTS:
    "Este cliente ya tiene un precio especial para esta habitación; edítelo en lugar de crear otro.",
  ADJUSTMENT_BELOW_MINIMUM:
    "El precio es menor al permitido.",
  INSUFFICIENT_STOCK: "No hay stock suficiente del producto.",
  TICKET_ALREADY_VOIDED: "Este ticket ya fue anulado.",
  CLIENT_BANNED: "Este cliente está vetado: solo puede entrar con un código de autorización de un Administrador.",
  CLIENT_REQUIRED: "Escriba el DNI o el nombre del cliente para alquilar.",
  CLIENT_HAS_RENTALS: "Este cliente tiene alquileres registrados y no se puede eliminar. Si no debe volver a entrar, vételo.",
  AUTH_CODE_INVALID: "El código de autorización es incorrecto, venció o ya fue utilizado.",
  SHIFT_NOT_OPEN: "No hay un turno de caja abierto.",
  RENTAL_NOT_OPEN: "El alquiler ya no está abierto.",
  INVALID_STATE_TRANSITION: "Esta operación no está permitida en el estado actual.",
  SELF_LOCKOUT_FORBIDDEN:
    "No puede desactivar su propia cuenta ni quitarse el permiso de gestionar usuarios; pídaselo a otro administrador.",
  INVALID_QUANTITY: "La cantidad no corresponde a la unidad del producto.",
};
