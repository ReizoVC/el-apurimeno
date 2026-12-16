-- Decisión 44: habitaciones entregadas sin cobrar. Tabla nueva; no toca los datos existentes.
CREATE TABLE "DeudaAlquiler" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "alquilerId" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "monto" INTEGER NOT NULL,
    "lineas" JSONB NOT NULL,
    "ajustePuntual" JSONB,
    "registradaPorId" TEXT NOT NULL,
    "registradaEn" DATETIME NOT NULL,
    "motivoSalida" TEXT,
    "ticketId" TEXT,
    "claveIdempotencia" TEXT NOT NULL,
    CONSTRAINT "DeudaAlquiler_alquilerId_fkey" FOREIGN KEY ("alquilerId") REFERENCES "Alquiler" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DeudaAlquiler_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DeudaAlquiler_registradaPorId_fkey" FOREIGN KEY ("registradaPorId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DeudaAlquiler_alquilerId_key" ON "DeudaAlquiler"("alquilerId");
CREATE UNIQUE INDEX "DeudaAlquiler_ticketId_key" ON "DeudaAlquiler"("ticketId");
CREATE UNIQUE INDEX "DeudaAlquiler_claveIdempotencia_key" ON "DeudaAlquiler"("claveIdempotencia");
CREATE INDEX "DeudaAlquiler_estado_idx" ON "DeudaAlquiler"("estado");
