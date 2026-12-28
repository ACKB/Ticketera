# Plan Técnico — 002 Calendario Visual `/reunion`

## Arquitectura
Cumple con `.specify/memory/constitution.md` (costo \$0/mes, sin librerías pagadas, RBAC/UTC estricto, proveedores intercambiables `MEETING_PROVIDER=google | teams | simulated`).

1. **Capa de tiempo y zonas horarias (`src/lib/timezone.ts`)**
   - Conversión bidireccional DST-safe (`localDateTimeToUtcIso`, `getDateKeyInTimezone`, `getMinutesInTimezone`).
   - Snapping (`15`/`30` min), recorte de bloques UTC al día local del observador (`clipSlotsToLocalDay`), fusión de intervalos (`mergeUtcSlots`), intersección exacta (`findExactOverlaps`) y aviso suave no bloqueante fuera de horario (`isRangeOutsideWorkHours`).
2. **Identidad y horario laboral (`src/lib/auth-server.ts`, `src/lib/auth-client.ts`)**
   - Exponer `workStartTime`, `workEndTime` y `workDays` en `/api/auth/me`.
3. **API UTC con RBAC (`src/app/api/meetings/availability/route.ts`)**
   - `GET`: lista participantes del ticket con zona horaria, horario laboral, color asignado, bloques UTC de `meeting_availability_slots` e intersecciones exactas.
   - `PUT`: verifica JWT + `canAccessTicket` y reemplaza únicamente los bloques del usuario autenticado (`user_id = user.id`).
4. **Componente interactivo (`src/components/ReunionScheduler.tsx`)**
   - React + Tailwind puro + Pointer Events (`setPointerCapture`, `touch-none` solo en la columna editable) para mouse y touch móvil (`375px`+).
   - Carriles paralelos por participante convertidos a la hora local del observador + franja esmeralda `Coinciden todos`.
   - Aviso claro cuando no existe ninguna coincidencia entre participantes (**US-05**) y botón **`Confirmar y agendar`** que llama a `POST /api/ms-graph/meetings` respetando `MEETING_PROVIDER` (**US-06**).
5. **Integración UI**
   - `src/app/page.tsx`: tarjetas `meeting_poll` en el chat + botón `/reunion` del compositor + modal `ReunionScheduler`.
   - `src/app/tickets/[id]/page.tsx`: reemplaza la vista estática por `ReunionScheduler` embebido.
