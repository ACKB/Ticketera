# Tasks — 002 Reunion Vertical Drag Calendar

> **Nota:** En el repositorio no existían `specs/002-reunion-calendar-drag/spec.md` ni `.specify/memory/constitution.md`; la implementación se realizó respetando las reglas del proyecto (`IMPLEMENTATION_PLAN.md`, `supabase/schema.sql`, `src/lib/timezone.ts`) y los requerimientos directos del usuario.

## Tareas

- [x] **T01 — Helpers de zona horaria DST-safe y cálculo de intersecciones (`src/lib/timezone.ts`)**
  - Conversión bidireccional local ↔ UTC (`localDateTimeToUtcIso`, `getDateKeyInTimezone`, `getMinutesInTimezone`).
  - Snapping (`snapMinutes` para `15` / `30` min) y formateo `HH:MM`.
  - Recorte de bloques UTC al día local del observador (`clipSlotsToLocalDay`), fusión de intervalos (`mergeUtcSlots`) y aviso suave fuera de horario laboral (`isRangeOutsideWorkHours`).
  - Strip de días (`getUpcomingDayKeys`) y helper de navegación (`addDaysToDateKey`).
- [x] **T02 — Exponer horario laboral personal en sesión (`src/lib/auth-server.ts`, `src/lib/auth-client.ts`)**
  - Incluir `workStartTime`, `workEndTime` y `workDays` en `/api/auth/me`.
- [x] **T03 — API RBAC de disponibilidad UTC (`src/app/api/meetings/availability/route.ts`)**
  - `GET`: devuelve participantes del ticket con zona horaria, horario laboral, color asignado, bloques UTC (`meeting_availability_slots`) e intersecciones exactas (`findExactOverlaps`).
  - `PUT`: valida JWT + `canAccessTicket` y reemplaza exclusivamente los bloques UTC del usuario autenticado en esa encuesta `/reunion`.
- [x] **T04 — Componente calendario vertical con Pointer Events (`src/components/ReunionScheduler.tsx`)**
  - Grilla vertical `07:00 – 22:00` con snaps `15 min` / `30 min` y `touch-none` en el carril interactivo (mouse + touch móvil).
  - Selector de día (pestañas de 7 días, flechas de semana y selector `<input type="date" />`) con puntos indicadores de bloques propios y coincidencias.
  - Crear bloques deslizando, redimensionar borde superior/inferior con grab handles táctiles y eliminar con botón `×`.
  - Carriles paralelos por participante (un color por persona) convertidos a la zona horaria local del observador, con franja esmeralda `Coinciden todos` en la intersección exacta.
  - Sombreado y aviso ámbar suave (no bloqueante) fuera del horario laboral personal.
- [x] **T05 — Integración en chat (`/`) y detalle de ticket (`/tickets/[id]`)**
  - `src/app/api/tickets/route.ts`: devolver `messageType` en los mensajes.
  - `src/app/page.tsx`: tarjetas interactivas `meeting_poll` con botón **Abrir calendario de disponibilidad**, botón `/reunion` del compositor que crea/abre el calendario, y modal `ReunionScheduler`.
  - `src/app/tickets/[id]/page.tsx`: reemplazo del texto estático `Jueves — 11:00–12:00` por `ReunionScheduler` embebido.
- [x] **T06 — Pruebas unitarias (`src/lib/__tests__/timezone.test.ts`), build y deploy**
  - Tests para snap `15`/`30`, conversión `America/Lima` ↔ `America/Santiago` (UTC-5 / UTC-3), recorte cross-timezone, intersección exacta (`11:00–19:00` PE + `18:00–20:00` CL = `16:00–18:00` PE), aviso suave fuera de horario y fusión de intervalos.
  - `53/53` tests pasando y `npm run build` sin errores.
