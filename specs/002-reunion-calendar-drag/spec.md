# Spec 002 — Calendario Visual `/reunion` (Estilo Google Calendar)

- **Estado:** Implemented
- **Responsable:** @ACKB
- **Fecha:** 2026-12-28

## 1. Problema / Objetivo
El flujo actual de `/reunion` no es visual ni intuitivo. Los participantes necesitan un **calendario vertical de horas estilo Google Calendar** donde puedan **arrastrar/deslizar** (drag-to-select) y redimensionar bloques de disponibilidad (ej. *11:00 – 19:00*, *16:00 – 18:00*) en varios días, viendo los bloques de todos convertidos a su propia zona horaria.

## 2. Usuarios y Permisos Afectados
- Todos los participantes del ticket (`admin`, `dispatcher`, `consultant`, `client_admin`, `client_user`) pueden marcar su disponibilidad y ver la del resto.

## 3. Historias de Usuario y Criterios de Aceptación
- [x] **US-01:** Como participante, quiero ver una **línea de tiempo vertical por horas** (ej. `07:00 – 22:00`, snaps de 15 o 30 min) en mi zona horaria local y cambiar de día fácilmente (mini calendario o pestañas de días).
- [x] **US-02:** Como participante, quiero **hacer clic y deslizar (drag)** verticalmente para crear mi bloque de disponibilidad (ej. `16:00 – 18:00`), y poder **estirar los bordes superior/inferior (resize)** o eliminarlo con un clic (`×`). Funcionar tanto con **mouse (escritorio)** como con **touch (móvil/PWA)**.
- [x] **US-03:** Como participante, quiero ver **los bloques de los demás participantes en paralelo** (un color por persona) ya convertidos a mi hora local, con una banda resaltada que indique la **intersección exacta donde todos coinciden**.
- [x] **US-04:** Como sistema, debo marcar con un aviso suave (sin bloquear) las horas fuera del horario laboral personal de cada participante.
- [x] **US-05:** Si no existe ninguna coincidencia entre todos, mostrar un aviso claro y notificar a los participantes para que agreguen más bloques u otros días.
- [x] **US-06:** Al confirmar una coincidencia, crear la reunión (`MEETING_PROVIDER=google | teams | simulated`) y registrar el bloque en el ticket.

## 4. Reglas de Negocio / Restricciones
- Guardar todos los rangos siempre en **UTC** (`start_at`, `end_at`).
- Sin librerías pesadas pagadas: componente propio en React + Tailwind (`pointer events` para mouse y touch).
- Mantener soporte responsive en escritorio y móvil (`375px`).
