# Plan Técnico — 002 Calendario Visual `/reunion`

## Arquitectura
Cumple con `.specify/memory/constitution.md` (costo \$0/mes, sin librerías pagadas, RBAC/UTC estricto, proveedores intercambiables `MEETING_PROVIDER=google | teams | simulated`).

1. **Capa de tiempo y zonas horarias (`src/lib/timezone.ts`)**
   - Conversión bidireccional DST-safe (`localDateTimeToUtcIso`, `getDateKeyInTimezone`, `getMinutesInTimezone`).
   - Snapping fijo de `15` min, recorte de bloques UTC al día local del observador (`clipSlotsToLocalDay`), fusión de intervalos (`mergeUtcSlots`), cálculo con asistentes obligatorios y opcionales bonus (`calculateRequiredAndOptionalOverlaps`) y aviso suave no bloqueante fuera de horario (`isRangeOutsideWorkHours`).
2. **Identidad y horario laboral (`src/lib/auth-server.ts`, `src/lib/auth-client.ts`)**
   - Exponer `workStartTime`, `workEndTime` y `workDays` en `/api/auth/me`.
3. **API UTC con RBAC (`src/app/api/meetings/availability/route.ts`)**
   - `GET`: lista **únicamente** a los participantes presentes en `public.ticket_participants` con zona horaria, horario laboral, color asignado, flag `isRequired`, bloques UTC de `meeting_availability_slots` e intersecciones obligatorias (más bonus opcionales). Soporta `?previewParticipants=1` para la selección previa al crear la encuesta.
   - `PUT`: verifica JWT + `canAccessTicket` + pertenencia a `ticket_participants` (`403` si no pertenece) y reemplaza únicamente los bloques del usuario autenticado (`user_id = user.id`).
   - `PATCH`: actualiza `ticket_messages.metadata.requiredUserIds` validando que haya al menos 1 asistente obligatorio perteneciente al ticket.
4. **Componente interactivo (`src/components/ReunionScheduler.tsx`)**
   - React + Tailwind puro + Pointer Events (`setPointerCapture`, `touch-none` solo en la columna editable) para mouse y touch móvil (`375px`+), **siempre en intervalos fijos de 15 minutos** (sin toggle `15m | 30m`).
   - Carriles paralelos por participante del chat convertidos a la hora local del observador + toggle `Oblig.`/`Opc.` en cada participante + franja esmeralda `Obligatorios` con badge `+N opc.` cuando también coinciden opcionales.
   - Aviso claro cuando falta disponibilidad de obligatorios o no existe coincidencia (**US-05** / **US-07**) y botón **`Confirmar y agendar`** que llama a `POST /api/ms-graph/meetings` respetando `MEETING_PROVIDER` (**US-06**).
5. **Integración UI**
   - `src/app/page.tsx`: modal de **"Nueva reunión — Asistentes"** (al pulsar `/reunion` o enviar `/reunion` en el chat) para elegir obligatorios vs. opcionales entre los participantes del chat antes de crear `meeting_poll`; tarjetas `meeting_poll` que abren `ReunionScheduler` directamente.
   - `src/app/tickets/[id]/page.tsx`: `ReunionScheduler` embebido con el mismo comportamiento.
