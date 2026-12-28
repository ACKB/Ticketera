# Tasks — 002 Calendario Visual `/reunion`

Alineado con [`.specify/memory/constitution.md`](../../.specify/memory/constitution.md), [`spec.md`](./spec.md) y [`plan.md`](./plan.md).

## Tareas

- [x] **T01 — Helpers de zona horaria DST-safe e intersecciones (`src/lib/timezone.ts`)**
  - Conversión bidireccional local ↔ UTC (`localDateTimeToUtcIso`, `getDateKeyInTimezone`, `getMinutesInTimezone`).
  - Snapping (`snapMinutes`), `clipSlotsToLocalDay`, `mergeUtcSlots` e `isRangeOutsideWorkHours` (aviso suave no bloqueante).
  - `calculateRequiredAndOptionalOverlaps`: exige coincidencia exacta de todos los asistentes obligatorios, reporta `missingRequiredUserIds` y devuelve `matchedOptionalUserIds` / `optionalBonusWindows` como bonus.
- [x] **T02 — Exponer horario laboral personal en sesión (`src/lib/auth-server.ts`, `src/lib/auth-client.ts`)**
  - Incluir `workStartTime`, `workEndTime` y `workDays` en `/api/auth/me`.
- [x] **T03 — API RBAC de disponibilidad UTC restringida al chat (`src/app/api/meetings/availability/route.ts`)**
  - `GET`: lista **estrictamente** los usuarios presentes en `public.ticket_participants` del ticket (con soporte `?previewParticipants=1`), sus bloques UTC y cálculo obligatorio/opcional.
  - `PUT`: verifica que el usuario pertenezca a `ticket_participants` (`403` si no) y reemplaza exclusivamente sus bloques UTC.
  - `PATCH`: actualiza `metadata.requiredUserIds` en el mensaje `meeting_poll` (validado contra `ticket_participants`, mínimo 1 obligatorio).
  - `POST /api/tickets` y `POST /api/tickets/[id]/messages`: registran automáticamente creador/asignado/remitente en `ticket_participants` y persisten `metadata.requiredUserIds`.
- [x] **T04 — Componente calendario vertical con Pointer Events (`src/components/ReunionScheduler.tsx`)**
  - Grilla vertical `07:00 – 22:00` en **pasos fijos de 15 min** (sin selector `15m | 30m`) y `touch-none` en la columna editable.
  - Selector de día (tira de 7 días, flechas de semana y selector de fecha).
  - Crear bloques deslizando, redimensionar borde superior/inferior y eliminar con botón `×`.
  - Carriles paralelos únicamente de participantes del chat con toggle `Oblig.` / `Opc.` por persona.
  - Franja esmeralda `Obligatorios` con badge bonus `+N opc.` cuando coinciden opcionales (**US-03**, **US-07**).
  - Aviso ámbar suave fuera del horario laboral (**US-04**), aviso claro sin coincidencia (**US-05**) y botón **`Confirmar y agendar`** (**US-06**).
- [x] **T05 — Selector de asistentes obligatorios/opcionales al crear `/reunion` (`src/app/page.tsx`, `src/app/tickets/[id]/page.tsx`)**
  - Modal previo **"Nueva reunión — Asistentes"** que muestra únicamente los participantes del chat con checkboxes `Obligatorio` / `Opcional` antes de crear la encuesta `meeting_poll`.
- [x] **T06 — Pruebas unitarias (`src/lib/__tests__/timezone.test.ts`), build y push a `origin/main`**
  - Incluye tests de `calculateRequiredAndOptionalOverlaps` (obligatorio faltante, intersección obligatoria y ventanas bonus opcionales).
