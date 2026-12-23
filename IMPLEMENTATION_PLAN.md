# Plan de Implementación Final — Ticketera (Open-Source / White-Label)

> [!NOTE]
> Todos los requerimientos y preguntas quedaron definidos. Este documento es la especificación lista para iniciar la **Fase 1** en [Ticketera](file:///home/antigravity/ACKB/Ticketera).

---

## 1. Resumen de Decisiones Cerradas

| Área | Decisión |
| :--- | :--- |
| **Stack & Costo** | **Next.js (App Router + PWA) + Tailwind + Supabase Free + Vercel Free** (**\$0/mes**). **Laya** en laptop vieja vía **Cloudflare Tunnel** (o VPS ~\$6/mes 24/7, aún más barato que un solo usuario de Freshdesk \$17/mes). |
| **Multi-empresa / GitHub** | Asistente **`/setup`** y panel **`/admin/settings`** (nombre, logo, color, prefijo, estados, módulos SAP editables y horarios laborales prudentes). |
| **Monedas** | **Multi-moneda** configurable en `/setup`, por empresa cliente (`organizations.currency`) y por consultor (`users.currency`): `PEN (S/)`, `USD ($)`, `CLP ($)`, etc. |
| **Estados** | **Configurables** (`workflow_statuses`), con preset SAP por defecto: `Abierto` → `En desarrollo` → `Pruebas` → `Producción` → `Cerrado`. |
| **Tickets Cerrados** | Se **ocultan automáticamente** de la bandeja y del buscador global; viven en **`/archived`**. Si un cliente responde un ticket cerrado, se **crea un ticket nuevo vinculado** (`parent_ticket_id`). |
| **Inteligencia (Laya)** | Clasifica `REQ`/`FUNC`/`GUIA`, sugiere módulo (`CO`, `FI`, `MM`...) y **lista todos los consultores** de esa área ordenados por menor carga. |
| **Control de Horas** | **El consultor NO edita horas.** Solo el **gestor del ticket (`dispatcher` / `admin`)** edita y aprueba las horas (facturables y reales). |
| **Redondeo de Reuniones** | Al terminar/agendar una reunión de Teams, se registran las horas **automáticamente redondeadas al múltiplo de 0.5h (30 min) más cercano**: `1:00 → 1.0h`, `1:15 → 1.5h`, `1:40 → 1.5h`. |
| **Reportes Mensuales** | **`/reports`**: Versión **Cliente** (solo horas aprobadas/facturables) y Versión **Interna** (horas reales × tarifa por consultor, respetando moneda y zona horaria de corte). |
| **Buscador** | **PostgreSQL Full-Text Search (`tsvector` + `GIN` en español)** filtrado primero por cartera (`Metalpren PE/CL`, `NGR`), buscando en chats, archivos y transcripciones de Teams. |
| **Acceso sin correo** | Panel **`/admin/users`** para asignar **clave temporal** o **enlace directo** si un consultor pierde acceso a su correo. |

---

## 2. Comando **`/reunion`** y Horario Laboral Personal

Para evitar errores de zona horaria y cruces entre días (ej. *9:00 AM Chile = 7:00 AM Perú*, o *3:00–4:00 PM Perú = 5:00–6:00 PM Chile*):

### A. Setup de Horario Laboral Personal (en perfil de cada usuario)
Cada usuario (interno o cliente) configura:
- `timezone` (ej. `America/Lima`, `America/Santiago`)
- `work_start_time` / `work_end_time` (ej. `09:00` – `18:00`)
- `work_days` (ej. lunes a viernes)
- Los bloques fuera del horario personal se marcan visualmente como **aviso suave** (no bloqueo): si el usuario decide aceptar igualmente, puede hacerlo.

### B. Flujo del comando `/reunion` dentro del chat
1. Al escribir **`/reunion`**, se publica una tarjeta interactiva de **calendario multi-día** para todos los participantes del ticket.
2. Cada participante marca qué **días y horas** está disponible (en su propia hora local).
3. **Todos pueden ver el horario libre del resto** convertido automáticamente a su propia zona horaria.
4. El sistema cruza **días + horas** en UTC y resalta las **coincidencias exactas** (ej. *"Jueves 24 — 11:00–12:00 Perú / 13:00–14:00 Chile"*).
5. Si **no se encuentra ninguna coincidencia**, **notifica automáticamente a todos** para proponer más días u horarios.
6. Al confirmar una fecha, se crea la reunión en Teams (Fase 2) y el registro de hora automático redondeado a `0.5h`.

---

## 3. Regla de Redondeo Automático de Horas (`src/lib/hours.ts`)

```ts
/**
 * Redondea una duración en minutos al múltiplo de 0.5 horas (30 min) más cercano.
 * Ejemplos:
 *  - 60 min (1:00) -> 1.0 h
 *  - 75 min (1:15) -> 1.5 h
 *  - 100 min (1:40) -> 1.5 h
 */
export function roundMeetingMinutesToHalfHour(minutes: number): number {
  if (minutes <= 0) return 0;
  const rounded = Math.round(minutes / 30) * 0.5;
  return Math.max(0.5, rounded);
}
```

---

## 4. Estructura de la Fase 1 a Construir

```text
Ticketera/
├── public/
│   ├── manifest.webmanifest      # PWA instalable
│   └── sw.js                     # Service Worker (Web Push + caché)
├── supabase/
│   └── schema.sql                # Tablas, RLS, triggers, índices GIN y presets SAP
└── src/
    ├── lib/
    │   ├── types.ts              # Tipos TypeScript
    │   ├── hours.ts              # Redondeo 0.5h + formateo multi-moneda
    │   ├── timezone.ts           # Cruce de disponibilidad multi-país + horario laboral prudente
    │   └── decision-engine.ts    # Adaptador Laya + fallback local de reglas SAP
    ├── app/
    │   ├── layout.tsx            # Registro PWA + tema responsive
    │   ├── page.tsx              # Bandeja filtrada por cartera + buscador + split-view / móvil
    │   ├── archived/page.tsx     # Tickets cerrados ocultos + buscador propio
    │   ├── setup/page.tsx        # Wizard white-label inicial
    │   ├── reports/page.tsx      # Reportes mensuales (Cliente vs Pago a Consultores)
    │   ├── tickets/[id]/page.tsx # Chat + participantes + horas (solo gestor) + reuniones/transcripción
    │   └── admin/
    │       ├── users/page.tsx    # Roles, módulos, carteras, tarifas/moneda y acceso sin correo
    │       └── settings/page.tsx # Branding, workflow_statuses y horarios laborales
    └── api/
        ├── classify/route.ts     # Laya (tipo, módulo, estado, disponibilidad de reuniones)
        └── search/route.ts       # Búsqueda GIN filtrada por cartera (solo tickets activos)
```

---

## 5. Verificación Planificada
- `npm run lint` y `npm run build` sin errores.
- Pruebas unitarias sobre:
  - `roundMeetingMinutesToHalfHour`: `60 → 1.0`, `75 → 1.5`, `100 → 1.5`.
  - `timezone.ts`: cruce de horarios Perú/Chile dentro de `09:00–17:00`.
  - `decision-engine.ts`: detección `CO`, `REQ`/`FUNC`/`GUIA` y transiciones de estado.
- Verificación visual en escritorio (*split-view*) y móvil (`375px`).
