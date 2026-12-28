# Plan Técnico — Ticketera Core (Estado Actual `155ca77`)

## Arquitectura
- **Frontend / API / PWA:** Next.js (App Router) + TypeScript + Tailwind CSS desplegado en **Vercel**.
- **Base de Datos / Auth / Realtime:** **Supabase** (PostgreSQL + RLS + índices GIN + Auth Google OAuth).
- **Storage (`src/lib/storage.ts`):** `gdrive` (scope `drive.file`, compartido solo con participantes), `onedrive` (Graph), `supabase` (bucket privado firmado), `r2` (SigV4).
- **Reuniones (`src/lib/google-calendar.ts` & `src/lib/microsoft-graph.ts`):** `MEETING_PROVIDER=google | teams | simulated`.
- **IA (`src/lib/decision-engine.ts`):** Adaptador para **Laya** + fallback local determinista SAP.

## Mapa de Rutas Clave
| Ruta | Propósito |
| :--- | :--- |
| `/login`, `/auth/callback` | Autenticación Google OAuth (Supabase Auth) |
| `/`, `/archived`, `/tickets/[id]` | Bandeja activa, archivados y chat/detalle |
| `/consultant/hours` | Registro de horas reales por consultor (sin datos de facturación) |
| `/reports` | Reportes mensuales (Cliente / Consultores / Margen) + CSV |
| `/admin/users`, `/admin/settings`, `/setup` | Usuarios, carteras, tarifas, marca y workflow |
| `/api/attachments/upload`, `/api/attachments/[id]/content` | Subida y vista previa segura de adjuntos |
| `/api/classify`, `/api/search`, `/api/push` | Clasificación Laya, búsqueda GIN y Web Push |
