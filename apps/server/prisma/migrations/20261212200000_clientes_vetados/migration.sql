-- Decisión 35: clientes vetados. Los tres campos van juntos: o los tres null, o los tres con valor.
ALTER TABLE "Cliente" ADD COLUMN "vetoMotivo" TEXT;
ALTER TABLE "Cliente" ADD COLUMN "vetadoEn" DATETIME;
ALTER TABLE "Cliente" ADD COLUMN "vetadoPorId" TEXT;
