# native: POS de El Apurimeño

Punto de venta del cajero (Tauri v2 + Vite + React). Trabaja todo el turno contra `apps/server`:
tablero de habitaciones, ingresos, horas adicionales, salidas, anulaciones, tienda y caja. No tiene reglas
de negocio propias: los tipos vienen de `@apurimeno/contracts`, los componentes de `@apurimeno/ui`, y lo
que se calcula en pantalla (estado temporal, total del carrito) usa las mismas funciones de
`@apurimeno/domain` que el servidor, que siempre vuelve a validar al cobrar.

```bash
pnpm dev          # solo la interfaz, en http://localhost:1420
pnpm tauri dev    # la aplicación de escritorio (requiere Rust)
```

## Conexión con el servidor

Mismo patrón que `apps/cleaning`:
- **URL:** `VITE_SERVIDOR_URL` (p. ej. `http://192.168.1.50:3001`). Por defecto `http://localhost:3001`,
  porque en el local el POS y el servidor corren en la misma máquina (Planos §4.3).
- **Capacitación:** un usuario que empieza con `capacitacion.` entra al servidor de capacitación: la misma URL en
  el puerto 3011, o `VITE_SERVIDOR_CAPACITACION_URL` (se fija al compilar). La sesión lo recuerda, y todas las
  pantallas muestran el banner "MODO CAPACITACIÓN" (`docs/INSTALACION_LOCAL.md`, sección 9).
- **CORS:** el servidor acepta siempre los orígenes del POS de escritorio (`tauri://localhost` y
  `http://tauri.localhost`) y, en desarrollo, `http://localhost:1420`.
- **Sesión:** usuario y contraseña contra `POST /auth/login`; solo entran cuentas con `pos.access`. El
  token queda en `localStorage`. Un 401 (sesión vencida, cuenta desactivada) vuelve al login.
- **Cobros:** cada uno lleva su `idempotency-key`, generada al preparar el cobro y conservada si el envío
  falla: reintentar nunca cobra dos veces (RF-59).

## Pantallas

| Pestaña | Qué hace |
|---|---|
| (sin turno) | Abrir turno con el efectivo inicial. Sin turno no se cobra (RN-32). |
| Habitaciones | Tablero por piso. Libre → panel de ingreso (con productos, decisión 37 de contracts); ocupada → estado en vivo, hora adicional, salida, anular, reimprimir. El panel de ingreso sigue abierto al cambiar de pestaña. |
| Tienda | Lector de código de barras, búsqueda, carrito, huésped o público, cobro. Vender más de lo que hay pide confirmar un aviso. Un producto por metro, kilo o litro lleva un campo para escribir la cantidad ("2.5"); el carrito guarda milésimas (decisión 31 de contracts). Con un ingreso abierto, lo que se toca va a ese ingreso a precio de huésped y se cobra desde Habitaciones; "Venta aparte" vuelve a la venta normal. |
| Caja | Movimientos manuales y cierre con arqueo ciego. |

## Decisiones de interfaz

- **Piso:** se toma del número de la habitación (205 → piso 2), solo para agrupar; pisos de abajo hacia
  arriba. El piso no es un dato del sistema (RN-13).
- **Colores de estado:** libre verde, a tiempo azul, por vencer ámbar, en cortesía naranja, sobretiempo
  rojo, por limpiar violeta, mantenimiento gris. El color siempre va con una etiqueta escrita.
- **Estado temporal en vivo:** el tablero se pide cada 15 s y trae la hora del servidor. Entre consultas, el
  POS recalcula el estado cada segundo con `calcularEstadoTemporal` del dominio sobre esa hora corregida
  (RF-07: nunca la hora del equipo).
- **Panel lateral** en vez de ventanas emergentes: el tablero sigue a la vista mientras se cobra.
- **Un método de pago por cobro.** El contrato admite varios, pero el caso normal es uno. En efectivo se
  pide lo recibido y se muestra el vuelto; vacío significa pago exacto.
- **Ajuste puntual** oculto tras "Ajustar precio…", y solo para quien tiene el permiso.
- **Anulación:** se elige el cobro en la lista del alquiler. El campo del código de autorización solo
  aparece si el usuario no tiene `tickets.void`.
- **Anular un ingreso con horas adicionales vigentes:** el servidor lo rechaza, porque las horas se anulan
  primero. El POS no muestra el mensaje crudo: recarga el alquiler y lista esas horas, cada una con su
  botón "Anular", usando el mismo motivo. Para un cajero, cada anulación consume su propio código (RN-46):
  el campo se limpia después de cada una. Cuando no quedan horas, se habilita anular el ingreso. Si al
  recargar no aparece ninguna hora (otra causa), se muestra el mensaje del servidor.
- **Arqueo ciego:** el comentario se pide sin revelar el esperado ni la diferencia; ambos aparecen
  recién con el turno cerrado.
- **Movimientos de caja:** se listan los registrados en la sesión; el servidor no tiene todavía una ruta
  para listar los del turno.
- **Salir con la caja abierta:** "Cerrar sesión" consulta el turno al servidor; si está abierto, no sale, lleva a
  Caja y avisa "Cierre la caja antes de salir." (pedido de Reizo, 15/12/2026). Si el cajero no puede cerrarla, un
  Administrador fuerza el cierre desde el Dashboard. Si la sesión vence sola a las 12 h, el turno sigue abierto: lo
  retoma la misma persona al volver a entrar, y nadie más puede abrir otro (decisión 42 de contracts).
- **Cerrar la caja cierra la sesión** (pedido de Reizo, 15/12/2026): al cerrar el turno se ve el resultado del arqueo
  y el único botón es "Salir". La sesión guardada se borra al momento, así que cerrar la ventana también sale.
- **"Paga después"** (decisión 44 de contracts): el ingreso se registra sin cobrar, la habitación muestra "Debe S/ X" en
  el tablero y se cobra desde su panel o desde la pestaña Deudas, que también lista a quienes ya salieron debiendo. Al
  elegir en un ingreso a un cliente que debe, se avisa y se puede cobrar ahí mismo.
- **Cliente obligatorio al ingresar** (decisión 43 de contracts): sin DNI ni nombre, "Cobrar" queda apagado.
- **Turno cerrado por un Administrador (CU-20):** el POS lo nota en la siguiente recarga (15 s) y vuelve a
  pedir la apertura.
- **Ventana:** 1280×800, mínimo 1024×700.

## Impresión

Cada cobro imprime su comprobante desde el servidor (ADR-05): el POS no habla con la impresora. Ver
"Impresión" en `apps/server/README.md`.

**Aviso de la impresora** (`componentes/AvisoImpresora.tsx`; RF-56, decisión 26 de contracts): si el último
comprobante no salió, arriba de todas las pestañas aparece qué pasa y qué hacer ("La impresora no tiene papel.
Coloque un rollo nuevo…"), cuántos comprobantes esperan y que el cobro ya quedó registrado, con un botón
"Reintentar ahora". El estado se pide cada 10 s y 2,5 s después de cada cobro; el servidor reintenta solo cada
30 s, así que el botón solo evita esperar. Si la impresora quedó sin configurar por un error en el servidor
(`problemaConfiguracion`), avisa que no se imprimen comprobantes y que avise a la administración, sin el detalle
técnico (que está en el Dashboard). Sin impresora configurada a propósito no se muestra nada: es de la
instalación, no del cajero. Probado en el navegador contra el servidor real con un puerto COM que no existe (aviso "sin conexión",
"Reintentar ahora") y, al reiniciarlo con salida a archivo, el comprobante pendiente salió solo.
