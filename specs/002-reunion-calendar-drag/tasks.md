# Tasks — 002 Calendario Visual `/reunion`

Alineado con [`.specify/memory/constitution.md`](../../.specify/memory/constitution.md), [`spec.md`](./spec.md) y [`plan.md`](./plan.md).

## Tareas

- [x] **T01 — Helpers de zona horaria DST-safe e intersecciones (`src/lib/timezone.ts`)**
  - Conversión bidireccional local ↔ UTC (`localDateTimeToUtcIso`, `getDateKeyInTimezone`, `getMinutesInTimezone`).
  - Snapping (`snapMinutes` para `15` / `30` min), `clipSlotsToLocalDay`, `mergeUtcSlots` e `isRangeOutsideWorkHours` (aviso suave no bloqueante).
- [x] **T02 — Exponer horario laboral personal en sesión (`src/lib/auth-server.ts`, `src/lib/auth-client.ts`)**
  - Incluir `workStartTime`, `workEndTime` y `workDays` en `/api/auth/me`.
- [x] **T03 — API RBAC de disponibilidad UTC (`src/app/api/meetings/availability/route.ts`)**
  - `GET`: devuelve participantes del ticket con zona horaria, horario laboral, color asignado, bloques UTC (`meeting_availability_slots`) e intersecciones exactas (`findExactOverlaps`).
  - `PUT`: valida JWT + `canAccessTicket` y reemplaza exclusivamente los bloques UTC del usuario autenticado (`user_id = user.id`).
- [x] **T04 — Componente calendario vertical con Pointer Events (`src/components/ReunionScheduler.tsx`)**
  - Grilla vertical `07:00 – 22:00` con snaps `15 min` / `30 min` y `touch-none` en el carril interactivo (mouse + touch móvil `375px`+).
  - Selector de día (pestañas de 7 días, flechas de semana y selector `<input type="date" />`) con indicadores de bloques propios y coincidencias.
  - Crear bloques deslizando, redimensionar borde superior/inferior y eliminar con botón `×`.
  - Carriles paralelos por participante convertidos a la hora local del observador + franja esmeralda `Coinciden todos` (**US-03**).
  - Aviso ámbar suave fuera del horario laboral (**US-04**).
  - Aviso claro cuando no existe ninguna coincidencia entre participantes (**US-05**).
  - Botón **`Confirmar y agendar`** que llama a `POST /api/ms-graph/meetings` respetando `MEETING_PROVIDER=google | teams | simulated` (**US-06**).
- [x] **T05 — Integración en chat (`/`) y detalle de ticket (`/tickets/[id]`)**
  - `src/app/api/tickets/route.ts`: devolver `messageType` en los mensajes.
  - `src/app/page.tsx`: tarjetas `meeting_poll`, botón `/reunion` del compositor y modal `ReunionScheduler`.
  - `src/app/tickets/[id]/page.tsx`: reemplaza el texto estático `Jueves — 11:00–12:00` por `ReunionScheduler` embebido.
- [x] **T06 — Pruebas unitarias (`src/lib/__tests__/timezone.test.ts`), build y push a `origin/main`**
  - Tests para snap `15`/`30`, conversión `America/Lima` ↔ `America/Santiago`, recorte cross-timezone, intersección exacta, aviso suave fuera de horario y fusión de intervalos.
  - Verificado con `node --test` (`53/53`) y `npm run build`.
