# web: Dashboard de El Apurimeño

Panel del Administrador (Next.js 15, App Router, solo componentes de cliente). Consulta y administra contra
`apps/server`: vista del día, turnos, estadísticas, historial, habitaciones, clientes y precios especiales, usuarios y rangos,
productos e inventario, configuración, métodos de pago, espejo en la nube, respaldos, auditoría, turnos,
códigos de anulación y reimpresión. No tiene reglas de negocio propias:
los tipos y esquemas vienen de `@apurimeno/contracts`, los componentes de `@apurimeno/ui`, y la vista previa
del comprobante usa `componerLineasComprobante` de `@apurimeno/domain`, la misma función que imprime el
servidor.

```bash
pnpm dev     # http://localhost:3000
pnpm build   # compila para producción; `pnpm start` la sirve
```

## Conexión con el servidor

Mismo patrón que `apps/native` y `apps/cleaning`:
- **URL:** `NEXT_PUBLIC_SERVIDOR_URL` (p. ej. `http://192.168.1.50:3001`). Por defecto, el mismo host desde
  el que se abrió el Dashboard, en el puerto 3001. Como es `NEXT_PUBLIC_`, se fija al compilar.
- **Capacitación:** un usuario que empieza con `capacitacion.` entra al servidor de capacitación: la misma URL en
  el puerto 3011, o `NEXT_PUBLIC_SERVIDOR_CAPACITACION_URL`. Se decide al escribir el usuario, antes de llamar a
  nada, y la sesión lo recuerda. Esa sesión muestra el banner "MODO CAPACITACIÓN", y en Espejo y Respaldos
  explica que la instancia no publica ni copia a la nube, a propósito (`docs/INSTALACION_LOCAL.md`, sección 9).
- **CORS:** en desarrollo el servidor ya acepta `http://localhost:3000`. En producción solo acepta el POS de
  escritorio, así que hay que agregar el origen del Dashboard: `CORS_ORIGINS=http://192.168.1.50:3000` (o la
  lista completa, separada por comas, si también se usa la app de limpieza).
- **Sesión:** usuario y contraseña contra `POST /auth/login`; solo entran cuentas con `dashboard.access`. El
  token queda en `localStorage` (`apurimeno.dashboard.sesion`). Un 401 vuelve al login.
- **Permisos:** el menú muestra solo las secciones que el usuario puede usar; el servidor vuelve a comprobar
  cada solicitud. Los mensajes de error del servidor (p. ej. `SELF_LOCKOUT_FORBIDDEN`) se muestran tal cual.

## Secciones

| Sección | Permiso | Qué hace |
|---|---|---|
| Vista general | `dashboard.access` | Hoy en tres números (vendido contra ayer a la misma hora, habitaciones ocupadas y pasadas de hora, caja abierta), de dónde vino el dinero (habitaciones y tienda, por método de pago) y las habitaciones por color. Debajo, el resumen de esta semana o este mes contra el periodo anterior a la misma altura: ventas por día o por semana, lo más vendido, clientes frecuentes y habitaciones más usadas, y la ganancia de la tienda (decisión 40: los clientes solo con `client_pricing.manage`, la ganancia solo con `inventory.manage`). Se refresca cada 30 s. Arriba, el aviso de la impresora (para quien tiene `pos.access` o `settings.manage`), solo si algo falla: `IMPRESORA_DISPOSITIVO` o `IMPRESORA_LOGO` con error al arrancar (con el motivo y qué corregir), sin impresora configurada, o la causa del último comprobante que no salió. |
| Turnos | `reports.view` | Una tarjeta por turno y su registro: cierre, cobros y movimientos. Con `shifts.force_close`, también el cierre forzado. |
| Historial | `client_pricing.manage` | Lo que pasó con una habitación o un cliente: estancias con todo lo que pagaron, ventas de tienda y cobros anulados por trabajador. |
| Estadísticas | `reports.view` | Qué días se vende más, comparación de dos meses, mejor y peor día, habitaciones más usadas, promedio por turno de cada cajero y formas de pago. |
| Habitaciones | `rooms.manage` | Alta, edición, bloqueo con motivo (`rooms.maintenance`) y reactivación. |
| Clientes y precios | `client_pricing.manage` | Búsqueda, alta y edición de clientes; precios especiales por habitación. |
| Productos | `inventory.manage` | Pestaña Productos: alta y edición con sus dos precios, activar y desactivar, y entrada, salida y conteo de stock. Pestaña Categorías: crear, renombrar y eliminar. Pestaña Historial: los movimientos de stock. |
| Usuarios | `users.manage` | Alta, edición, desactivación, rangos y cambio de contraseña. |
| Rangos | `users.manage` | Alta y edición de la combinación de permisos. |
| Configuración | `settings.manage` | Parámetros de alquiler, comprobante, impresora y tienda. |
| Métodos de pago | `settings.manage` | Alta, edición y habilitación. |
| Espejo en la nube | `settings.manage` | Hora de la última publicación del resumen para la propietaria, el error si lo hay, "Sincronizar ahora" y "Re-sincronizar todo". |
| Respaldos | `settings.manage` | Última copia local (cada 15 min) y externa (diaria, cifrada), el error si lo hay y "Copiar ahora". |
| Auditoría | `audit.view` | Registros filtrables y paginados, con valor previo y nuevo. |
| Deudas | `tickets.void` | Habitaciones que entraron sin pagar y siguen debiendo; anular con motivo las que ya no se van a cobrar (decisión 44). |
| Códigos de autorización | `tickets.void` | Generar un código de un solo uso para que un cajero anule un cobro (RF-65) o reintente un cierre de turno tras 3 rechazos (decisión 25). |
| Reimpresión | `tickets.reprint` | Buscar un ticket y encolar su copia. |

## Decisiones de interfaz

- **Menú lateral fijo** agrupado en Administración, Sistema y Control. Cada página sigue el mismo patrón:
  la tabla a la izquierda y el formulario en un panel a la derecha, sin ventanas emergentes.
- **Días de Lima:** los periodos se eligen en días (desde y hasta, ambos incluidos) y se envían al servidor
  como `[desde, hasta)` en UTC. Lima es UTC−5 todo el año, así que un día empieza a las 05:00 UTC. Hay atajos:
  Hoy, Ayer, Últimos 7 días y Este mes.
- **Qué cuenta como venta:** suma los cobros vigentes (ingresos, horas
  adicionales y tienda) emitidos en el periodo que siguen vigentes. Un cobro anulado queda fuera, y su
  compensatorio también. Los movimientos manuales de caja no son ventas. "Ingresos de hoy" en la vista
  general usa el mismo reporte.
- **Montos:** se escriben en soles (`25`, `25.5`, `25.50`) y viajan en céntimos enteros.
- **Formularios validados con el contrato:** la configuración se valida en el navegador con
  `ConfiguracionEntradaSchema`, así que un término fiscal en el comprobante se marca antes de enviar.
- **Leyenda del comprobante:** editable y obligatoria (decisión 21), con un enlace para restaurar la
  original. La vista previa muestra el comprobante exacto en 58 u 80 mm, con el logotipo arriba: el que tiene
  cargado el servidor (`GET /impresora/logo`, decisión 27), centrado y a la escala del texto (12 puntos por
  carácter). Si el servidor imprime sin logotipo, o el logotipo no cabe en el papel, la vista previa lo dice.
- **Íconos:** `app/favicon.ico`, `icon1.png`, `icon2.png` y `apple-icon.png` se generan con `pnpm iconos` desde el
  ícono maestro (ver `recursos/README.md`); no se editan a mano.
- **RN-43 visible:** junto a los parámetros de tiempo se aclara que solo rigen para los ingresos nuevos.
- **`afectaCaja`** se elige al crear el método de pago; al editar queda bloqueado con la razón a la vista
  (decisión 20).
- **Autobloqueo:** en la cuenta propia, "Cuenta activa" viene deshabilitado y un aviso explica que no puede
  quitarse el permiso de gestionar usuarios. Si lo intenta por los rangos, el servidor lo rechaza y se
  muestra su mensaje.
- **Rangos:** los permisos se agrupan por área (acceso, caja, alquileres, tienda, control), con la
  descripción en castellano y el código del catálogo al lado.
- **Auditoría:** los filtros se aplican con "Filtrar" y se paginan de 50 en 50 con el cursor del servidor
  ("Cargar más"). Cada fila se despliega y muestra los campos que cambiaron. El id de la entidad abre todo su
  historial.
- **Turnos:** se agrupan por el día en que se abrieron, y los que siguen sin cerrar salen siempre, con el tiempo que
  llevan. El cierre y el esperado aparecen recién con la caja cerrada (RN-34). El cierre forzado está en el registro del
  turno. El propio turno no se fuerza: se cierra desde el POS.
- **Reimpresión:** se busca por número exacto o por periodo. Antes de reimprimir se ve el detalle del ticket;
  después, el contenido exacto de la copia (con COPIA) y el estado del trabajo en la cola. No hay una ruta
  para seguir el trabajo hasta "impreso", así que se informa el estado con el que quedó encolado.
- **Espejo en la nube:** lo más grande es la hora de la última publicación correcta, porque es la que ve la
  propietaria, con un "hace N min" orientativo. Si pasaron más de dos intervalos sin publicar, aparece
  "Desactualizado". El error de la última vuelta se muestra con su causa en castellano y el mensaje del
  servidor, aclarando que el local sigue funcionando. "Re-sincronizar todo" pide confirmación, porque tarda más
  y solo hace falta si el espejo quedó desfasado. Sin las variables `ESPEJO_*`, la pantalla dice qué falta en
  vez de mostrar botones. El estado se refresca cada 30 s para ver las vueltas automáticas.
- **Productos:** el stock no se edita a mano: un producto nuevo empieza en 0 y cambia con "Entrada", "Salida" (con un
  motivo fijo, y detalle obligatorio si es "Otro") y "Contar" (el servidor lo registra en el kardex). Si otra venta
  cambió el stock mientras tanto, el servidor rechaza la salida o el conteo y la lista pasa a mostrar el stock actual.
  La búsqueda acepta nombre, SKU o código de barras, así que se puede escanear el producto para encontrarlo; el Enter
  del lector no envía nada. Un producto inactivo sale del POS y aquí queda oculto salvo con "Mostrar inactivos", para
  reactivarlo. "Sin stock" va en rojo si es 0 o negativo; un producto en su mínimo o por debajo lleva un aviso ámbar. El
  filtro de stock deja solo los que están bajo el mínimo, o solo los que están sin stock o en negativo. "Nuevo
  producto" espera a que exista una categoría.
- **Ficha del producto (decisión 31 de contracts):** SKU, unidad de venta (unidad, metro, kilo o litro), costo y
  mínimos. Con metro, kilo o litro, las cantidades admiten hasta tres decimales y los precios se muestran "/ m". Las
  cantidades viajan en milésimas; la pantalla las muestra en su unidad. La unidad solo se puede cambiar mientras el
  producto no tenga movimientos ni ventas.
- **Historial:** los últimos 200 movimientos, de todos los productos o de uno, con el stock que dejó cada uno. Una venta
  que dejó el stock en negativo se marca "Sin stock". No se pagina: para ir más atrás, se filtra por producto.
- **Versiones nuevas:** arriba de todas las secciones, para quien tenga `system.update`, con la nota y el botón
  "Actualizar", que primero dice cuánto tiempo no se podrá cobrar y que el POS se cierra. Se revisa cada 10 minutos contra
  el servidor, que a su vez mira GitHub cada 6 horas. Mientras se instala, el servidor y el Dashboard se reinician: la
  página ya cargada sigue esperando, consulta cada 3 s y no muestra los errores de conexión. Si lo publicado no tiene una
  firma válida o la instalación falla, muestra una alerta roja. Quien ya tenía la sesión abierta recibe el permiso al
  volver a entrar.
- **"Recargar":** para cualquiera, cuando el servidor tiene otra versión que la de la página abierta. La de la página se
  fija al compilar, desde `apps/native/src-tauri/tauri.conf.json`. Limpieza hace lo mismo.
- **Categorías:** tienen su propia pestaña dentro de Productos, para que no queden debajo de una lista larga. Eliminar
  una vacía pide confirmar; una con productos pide elegir a qué categoría moverlos, incluidos los inactivos.
- **Respaldos:** el mismo patrón que el espejo: la hora de la última copia en grande, "Desactualizado" en
  ámbar y el error del último intento con su causa. Si la copia externa no está configurada, se muestra en
  rojo, porque sin ella una falla del disco se lleva la base y sus copias locales. Restaurar no se hace desde
  aquí: exige detener el servidor.
- **Códigos de autorización:** primero se elige para qué es (anular un cobro o reintentar un cierre de turno, con
  su explicación) y después un botón. El código se muestra grande, una sola vez, con su hora de
  vencimiento y la advertencia de que no se puede volver a ver: el servidor solo guarda su hash y el
  Dashboard no lo guarda en el navegador (recargar o salir lo borra de la pantalla).
- **Nombres de usuario:** listarlos exige `users.manage`. Sin ese permiso las pantallas muestran el id en vez
  de fallar enteras.
- **Colores de estado de habitación:** los mismos que el POS (libre verde, ocupada azul, por limpiar violeta,
  mantenimiento gris).
