# Tasks — Ticketera Core & Próximos Pasos

## Completado (`[x]`)
- [x] Esquema PostgreSQL, RLS, índices GIN y migraciones en Supabase (`supabase/schema.sql`)
- [x] Seed inicial realista (`supabase/seed.sql`)
- [x] Login real Google OAuth + `auth.uid()` + RBAC por rol y cartera
- [x] Chat tipo WhatsApp alineado por `sender_id === currentUser.id`
- [x] Subida de adjuntos con caption, confirmación manual y barra de progreso XHR
- [x] Adaptador multi-proveedor `gdrive | onedrive | supabase | r2` + proxy de preview Drive
- [x] Modelo de 3 valores de horas, `/consultant/hours` y control de margen neto
- [x] Redondeo automático de reuniones a `0.5h` y reportes mensuales CSV/Excel
- [x] Google Calendar/Meet + Microsoft Graph (modo live/simulado) + Web Push VAPID
- [x] Tests unitarios en verde y deploy en `https://ticketera-wheat.vercel.app`

## Pendiente (`[ ]`)
- [ ] Sincronizar `specs/` y `.specify/` en la carpeta de **Google Drive** de Ticketera
- [ ] Conectar endpoint real de **Laya** (`LAYA_ENDPOINT`) vía Cloudflare Tunnel o VPS
- [ ] Habilitar **Google Drive API** + `STORAGE_PROVIDER=gdrive` en Vercel (producción)
- [ ] Rotar claves expuestas en pruebas (`sb_secret_...` y `GOOGLE_CLIENT_SECRET`) antes de salir a producción real
- [ ] Solicitar a TI registro en **Microsoft Entra ID** si se activa Teams + OneDrive corporativo
