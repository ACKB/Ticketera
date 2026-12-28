# Constitución de Ticketera (Spec-Driven Development)

> Principios no negociables que rigen toda especificación, plan técnico y cambio de código en **Ticketera**.

## 1. Costo \$0/mes y White-Label primero
- Ninguna funcionalidad base debe obligar a pagar licencias ni servidores dedicados.
- Stack base: **Next.js (App Router) + TypeScript + Tailwind + Supabase Free + Vercel Free**.
- Nada hardcodeado a una sola empresa (todo nombre, logo, color, prefijo, estados y módulos se configuran en `/setup` y `/admin/settings`).

## 2. Seguridad y Doble Visibilidad Estricta
- Toda consulta y mutación pasa por autenticación real (**Supabase Auth**) y políticas **RLS / RBAC**.
- Los usuarios **cliente** jamás ven notas internas, `hours_actual`, tarifas ni ganancia neta.
- Los **consultores** jamás ven `hours_billable`, tarifas del cliente ni ganancia neta.
- El **almacenamiento** solo guarda metadatos en Supabase (`storage_provider`, `external_item_id`, `web_url`), nunca binarios en la base de datos.

## 3. Identidad y UX Consistente (Escritorio + Móvil PWA)
- En el chat, **siempre**: mensajes propios (`sender_id === currentUser.id`) a la **derecha**; mensajes de otros a la **izquierda**, sin importar el rol.
- Nunca auto-enviar adjuntos al seleccionarlos: siempre permitir **caption/comentario**, confirmación explícita y **barra de progreso real (`%` / `KB/MB`)**.
- Todas las fechas se almacenan en **UTC (`TIMESTAMPTZ`)** y se muestran en la zona horaria del usuario/sede.

## 4. Arquitectura de Proveedores Intercambiables
- **Almacenamiento:** `STORAGE_PROVIDER=gdrive | onedrive | supabase | r2` (siempre con modo simulado limpio si faltan credenciales).
- **Reuniones:** `MEETING_PROVIDER=google | teams | simulated`.
- **Inteligencia (Laya):** adaptador `decision-engine.ts` con respaldo determinista local si Laya no está disponible.

## 5. Flujo Spec-Kit Obligatorio
1. Toda nueva feature nace en `specs/<NNN>-<nombre>/spec.md`.
2. Se traduce a un `plan.md` y una lista verificable `tasks.md`.
3. Ningún PR/commit se cierra sin `node --test` y `npm run build` en verde.
4. La documentación de `specs/` y `.specify/` se refleja también en la carpeta **Google Drive de Ticketera**.
