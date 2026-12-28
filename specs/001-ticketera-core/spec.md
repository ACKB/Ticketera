# Spec 001 — Ticketera Core (Plataforma White-Label de Tickets)

- **Estado:** Done (en producción en `https://ticketera-wheat.vercel.app`)
- **Repositorio:** `ACKB/Ticketera`

## 1. Objetivo
Reemplazar Freshdesk (\$17/agente/mes) y la coordinación informal por WhatsApp/correo con una **PWA** gratuita (\$0/mes) para consultoría multi-empresa (preset SAP).

## 2. Capacidades Implementadas
1. **White-Label (`/setup`, `/admin/settings`):** branding, prefijo de tickets, estados configurables (`workflow_statuses`) y módulos editables (`CO`, `FI`, `MM`, `SD`, `PP`, `ABAP`, `BASIS`).
2. **Carteras por empresa/país:** aislamiento por `user_organization_assignments` (ej. Metalpren PE/CL vs. NGR).
3. **Bandeja y Archivados (`/`, `/archived`):** tickets cerrados ocultos de la bandeja y del buscador global; responder a un ticket cerrado crea un ticket nuevo vinculado (`parent_ticket_id`).
4. **Buscador Full-Text (GIN en español):** filtrado primero por cartera en tickets, chats, archivos y transcripciones.
5. **Chat tipo WhatsApp + Adjuntos:**
   - Mensajes propios a la derecha (`sender_id === currentUser.id`) para todos los roles.
   - Adjuntos con vista previa, caption, confirmación manual y barra de progreso XHR (`%` / `KB/MB`).
   - Visor modal con proxy/fallback para imágenes de Google Drive.
6. **Almacenamiento multi-proveedor (`src/lib/storage.ts`):** `STORAGE_PROVIDER=gdrive | onedrive | supabase | r2`.
7. **Control de horas de 3 valores y margen neto:**
   - `estimated_hours` | `hours_actual` (consultor en `/consultant/hours`) | `hours_billable` (`admin`/`dispatcher`).
   - Redondeo automático de reuniones a intervalos de `0.5h` (`1:15 → 1.5h`, `1:40 → 1.5h`).
8. **Reportes mensuales (`/reports`):** exportación CSV/Excel en 3 vistas (**Cliente**, **Pago a Consultores**, **Control de Margen Admin**).
9. **Auth Google OAuth + Recuperación sin correo (`/admin/users`):** roles reales sincronizados con `auth.uid()`.
10. **Reuniones (`/reunion`) y Laya (`/api/classify`):** calendario multi-zona horaria (`America/Lima` / `America/Santiago`), Google Calendar/Meet + Microsoft Graph (opcional), y clasificación `REQ/FUNC/GUIA` + módulo SAP + estado.
11. **PWA + Web Push (`/api/push`):** instalable en móvil/escritorio con Service Worker (`public/sw.js`).
