# Spec 002 — Calendario Visual `/reunion` (Estilo Google Calendar)

- **Estado:** Implemented
- **Responsable:** @ACKB
- **Fecha:** 2026-12-28

## 1. Problema / Objetivo
El flujo actual de `/reunion` no es visual ni intuitivo. Los participantes necesitan un **calendario vertical de horas estilo Google Calendar** donde puedan **arrastrar/deslizar** (drag-to-select) y redimensionar bloques de disponibilidad (ej. *11:00 – 19:00*, *16:00 – 18:00*) en varios días, viendo los bloques de todos convertidos a su propia zona horaria.

## 2. Usuarios y Permisos Afectados
- Únicamente los **participantes incluidos explícitamente en el ticket/chat** (`public.ticket_participants`) aparecen en el calendario y pueden marcar su disponibilidad.
- No se muestran usuarios ajenos al ticket. Si un `admin`/`dispatcher` externo abre la vista sin estar en `ticket_participants`, la ve en modo solo lectura.

## 3. Historias de Usuario y Criterios de Aceptación
- [x] **US-01:** Como participante, quiero ver una **línea de tiempo vertical por horas** (`07:00 – 22:00`, **pasos fijos de 15 min**, sin selector `15m | 30m`) en mi zona horaria local y cambiar de día fácilmente (pestañas de días, flechas de semana y selector de fecha).
- [x] **US-02:** Como participante, quiero **hacer clic y deslizar (drag)** verticalmente para crear mi bloque de disponibilidad (ej. `16:00 – 18:00`), y poder **estirar los bordes superior/inferior (resize)** o eliminarlo con un clic (`×`). Funcionar tanto con **mouse (escritorio)** como con **touch (móvil/PWA)**.
- [x] **US-03:** Como participante, quiero ver **los bloques únicamente de los demás participantes del chat en paralelo** (un color por persona) ya convertidos a mi hora local, con una banda resaltada que indique la **intersección exacta**.
- [x] **US-04:** Como sistema, debo marcar con un aviso suave (sin bloquear) las horas fuera del horario laboral personal de cada participante.
- [x] **US-05:** Si no existe ninguna coincidencia entre los asistentes obligatorios, mostrar un aviso claro para que agreguen más bloques u otros días.
- [x] **US-06:** Al confirmar una coincidencia, crear la reunión (`MEETING_PROVIDER=google | teams | simulated`) y registrar el bloque en el ticket.
- [x] **US-07:** Como creador/participante, quiero elegir **qué participantes del chat son obligatorios (`required`) y cuáles opcionales (`optional`)** al crear la reunión (y poder ajustarlo luego en el calendario). El cálculo de coincidencia exige que coincidan **todos los obligatorios**, y muestra como **bonus** si también coinciden los opcionales.

## 4. Reglas de Negocio / Restricciones
- Guardar todos los rangos siempre en **UTC** (`slot_start_utc`, `slot_end_utc`) en `meeting_availability_slots`, y la lista de `requiredUserIds` en `ticket_messages.metadata`.
- Intervalos fijos de **15 minutos** en toda la grilla (sin toggle `15m | 30m`).
- Sin librerías pesadas pagadas: componente propio en React + Tailwind (`pointer events` para mouse y touch).
- Mantener soporte responsive en escritorio y móvil (`375px`).
