# Quincena — Finanzas personales

Aplicación local de escritorio para Windows. No requiere cuentas en línea, servicios externos ni conexión a Internet durante el uso. Los datos iniciales están vacíos; crea tu primera cuenta desde Inicio.

## Requisitos y ejecución

Instala Node.js 24 LTS (con npm). Abre PowerShell en esta carpeta y ejecuta:

```powershell
npm ci
npm run desktop
```

La primera instalación descarga las dependencias. Después de instalarlas, el funcionamiento es local. También puedes usar `INICIAR-WINDOWS.bat`. Para abrir la versión ya compilada de este ZIP sin instalar dependencias npm, ejecuta `ABRIR-EN-NAVEGADOR.bat` (requiere Node.js 24). Si estás modificando el código y quieres recompilar para el navegador:

```powershell
npm run build
npm start
```

Abre `http://127.0.0.1:4317`. Para desarrollo con recarga automática: `npm run dev`.

## Generar instalador Windows

Desde Windows, con las dependencias instaladas:

```powershell
npm run dist:win
```

El instalador NSIS aparece en `release/` (salida de electron-builder). Puede requerir descargar componentes durante la compilación. El instalador no está firmado digitalmente. No se distribuye un ejecutable precompilado en este ZIP.

## Qué incluye

- Inicio: resumen financiero, compromisos, cuentas, presupuesto y movimientos recientes.
- Movimientos: ingresos, gastos, transferencias, filtros y exportación CSV.
- Cuentas: alta, renombrado, saldo derivado del historial, reservas y transferencias.
- Mi quincena y Presupuestos: asignaciones por categoría y cuenta, períodos del 1–15 y 16–fin, progreso real.
- Mi quincena: registra el dinero recibido por período, asigna gastos y aplica el ingreso completo una sola vez a la cuenta seleccionada al finalizar.
- Deudas: registro y abonos vinculados; el abono reduce el saldo de la cuenta.
- Ahorros: metas, aportes reservados y liberación de reservas.
- Lista de deseos: prioridades, objetivos y registro de compra como gasto.
- Pagos recurrentes: programar, pausar y confirmar pagos; el siguiente vencimiento avanza al pagar. En esta versión, quincenal significa cada 14 días.
- Reportes: ingresos, gastos, flujo neto, transferencias y categorías.
- Configuración: categorías personalizadas, respaldo SQLite y CSV.

## Reglas financieras

- Se almacenan centavos enteros para evitar errores de coma flotante.
- El saldo nace del saldo inicial más movimientos. Una transferencia no es ingreso ni gasto.
- Un presupuesto es una planificación, no un débito. El gasto se contabiliza por cuenta, categoría y fecha de quincena.
- Un aporte a una meta reserva dinero existente; libera fondos antes de gastar la reserva. Para mover dinero entre bancos, usa Transferencia.
- Las operaciones vinculadas a deudas, compras y pagos recurrentes no se pueden borrar desde Movimientos; esta versión no incorpora todavía un flujo formal de reversión de esas operaciones.
- Los pagos recurrentes no se cargan automáticamente a una cuenta: se requiere confirmación manual.

## Datos, respaldo y restauración

En modo navegador, la base de datos está en `data/quincena.sqlite` dentro del proyecto. En modo Electron, se guarda en el directorio de datos de la aplicación (normalmente `%APPDATA%\Quincena\data\quincena.sqlite` en Windows). Ambas ejecuciones usan bases separadas por defecto.

En Configuración → Crear respaldo SQLite se genera una copia consistente de la base de datos en `data/backups`. El mensaje confirma la ruta.

Para restaurar, cierra completamente Quincena y conserva una copia del directorio de datos actual, incluyendo archivos `-wal` y `-shm` si existen. En un directorio de datos nuevo y vacío, copia el respaldo con el nombre `quincena.sqlite`. Arranca el modo navegador apuntando a ese directorio con `$env:QUINCENA_DATA_DIR = 'C:\ruta\restaurada'` y `npm start` para verificar el resultado antes de sustituir datos de escritorio. Para restaurar en escritorio con Quincena cerrada, renombra el directorio `data` antiguo (conservándolo) y coloca el directorio verificado en su lugar. No mezcles los archivos auxiliares de bases distintas.

El CSV es para lectura en Excel, no para restaurar una base completa. SQLite no está cifrado; protege los archivos con tu cuenta de Windows o cifrado de disco. No sincronices una base abierta en varias computadoras.

## Arquitectura

- `src/`: React + TypeScript, Vite, CSS propio y Lucide.
- `backend/database.mjs`: Node.js, SQLite nativo, transacciones atómicas, validaciones y modelo de datos.
- `backend/server.mjs`: servidor HTTP local, limitado a loopback, sesión y API.
- `desktop/main.cjs`: ventana y ciclo de vida de Electron.
- `tests/`: pruebas de integridad financiera.

## Verificar cambios

```powershell
npm test
npx tsc --noEmit
npm run build
```

Versión inicial funcional; la compilación del instalador y la prueba de interfaz interactiva en Windows deben realizarse en el equipo de destino. No hay sincronización bancaria, login remoto, cifrado integrado, PIN ni importación directa de Excel en esta versión.
