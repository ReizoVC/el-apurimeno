-- Decisión 45: en una base existente, el rango Cajero puede marcar habitaciones limpias o sucias. La semilla lo da en una base nueva.
INSERT OR IGNORE INTO "RangoPermiso" ("rangoId", "permiso")
SELECT "id", 'cleaning.mark_ready' FROM "Rango" WHERE "id" = 'rango-cajero';
