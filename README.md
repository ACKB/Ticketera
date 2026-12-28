# Ticketera (Open-Source / White-Label)

Sistema de gestión de tickets estilo **Linear / Intercom / Freshdesk / WhatsApp Web** diseñado para consultoría SAP y soporte multi-empresa, con **Next.js 15 (App Router + PWA)**, **Tailwind CSS v4**, **Supabase Free** y **Vercel Free** (**$0/mes**).

## Características principales

- **Split-view en escritorio y PWA en móvil** (instalable en Android / iOS).
- **Multi-empresa y multi-moneda** (`PEN`, `USD`, `CLP`, `EUR`) configurable en `/setup`.
- **Estados configurables** (`workflow_statuses`) con preset SAP (`Abierto → En desarrollo → Pruebas → Producción → Cerrado`).
- **Tickets cerrados ocultos** en `/archived`; si un cliente responde, se crea automáticamente un ticket vinculado (`parent_ticket_id`).
- **Comando `/reunion` multi-país** (Perú ↔ Chile) con aviso suave fuera de horario laboral y **redondeo automático a `0.5h`** (`60→1.0h`, `75→1.5h`, `100→1.5h`).
- **Reuniones intercambiables (`MEETING_PROVIDER=google | teams | simulated`)** en `POST /api/ms-graph/meetings`: **Google Calendar/Meet** (vía Google OAuth en Supabase Auth para demos sin Entra ID), **Microsoft Teams / Graph API** (listo para cuando TI apruebe la app) y **modo simulado limpio** si aún no hay credenciales.
- **Almacenamiento intercambiable (`STORAGE_PROVIDER=gdrive | onedrive | supabase | r2`)**: **Google Drive** (15 GB gratis, scope limitado `drive.file`, carpeta `Ticketera/{ticket_number}` compartida solo con participantes del chat), **OneDrive / SharePoint**, **Supabase Storage** (bucket privado con subida directa firmada de hasta 50 MB como respaldo automático sin Entra ID) o **Cloudflare R2**.
- **Laya AI** (`POST /api/classify`) con respaldo de reglas SAP locales.
- **Reportes mensuales** (`/reports`) con exportación a **CSV/Excel**: versión **Cliente** (horas aprobadas/facturables) y versión **Interna** (horas reales × tarifa por consultor).
- **Notificaciones Web Push (VAPID)** (`POST /api/push` + Service Worker `public/sw.js`).

## Despliegue gratuito en Vercel + Supabase

### 1. Base de datos en Supabase (Free)
1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. Ve al **SQL Editor** y ejecuta el contenido completo de `supabase/schema.sql`.
3. Copia la URL del proyecto y las claves `anon` y `service_role`.

### 2. Deploy en Vercel (Free)
1. Importa este repositorio (`ACKB/Ticketera`) en [vercel.com](https://vercel.com).
2. En **Settings → Environment Variables**, agrega las variables de `.env.example` (empezando por las de Supabase; MS Graph, Google, Laya, VAPID y R2 son opcionales para arrancar).
3. Haz click en **Deploy**.

### 3. Google OAuth (Supabase Auth) + Google Calendar/Meet + Google Drive opcional
1. En [Google Cloud Console](https://console.cloud.google.com/), habilita **Google Calendar API** (y **Google Drive API** si usarás `STORAGE_PROVIDER=gdrive`) y crea credenciales **OAuth Client ID** (tipo *Web application*).
2. Añade la Callback URL de Supabase (`https://<tu-proyecto>.supabase.co/auth/v1/callback`) en *Authorized redirect URIs*.
3. En **Supabase → Authentication → Providers → Google**, pega `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. Al iniciar sesión, la app solicita `https://www.googleapis.com/auth/calendar.events` y `https://www.googleapis.com/auth/drive.file` (acceso mínimo: Drive solo permite ver/gestionar los archivos subidos por Ticketera) para obtener `session.provider_token`.
4. En Vercel / `.env.local`, configura `MEETING_PROVIDER=google`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (y opcionalmente `GOOGLE_REFRESH_TOKEN` si agendas sin pasar `googleAccessToken` desde la sesión). Para guardar adjuntos en Drive, agrega `STORAGE_PROVIDER=gdrive` (los archivos se guardan en `Ticketera/{ticket_number}` y se comparten con `role: reader` únicamente con los correos participantes del ticket; solo los metadatos van a Supabase).
5. Cuando TI apruebe Microsoft Entra ID, cambia solo `MEETING_PROVIDER=teams` / `STORAGE_PROVIDER=onedrive` y carga `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`.

### 4. Desarrollo local y pruebas
```bash
npm install
cp .env.example .env.local
npm run dev
```

Pruebas unitarias y build de producción:
```bash
node --test --experimental-strip-types src/lib/__tests__/*.test.ts
npm run build
```
