-- =============================================================================
-- Ticketera — Seed Inicial Idempotente (Demo Realista)
-- Seguro para ejecutarse múltiples veces sin duplicar registros.
-- =============================================================================

-- 1. Configuración White-Label por defecto (singleton)
insert into public.app_settings (
  id,
  company_name,
  primary_color,
  ticket_prefix,
  default_currency,
  default_timezone,
  default_work_start_time,
  default_work_end_time,
  default_work_days,
  setup_completed
) values (
  '00000000-0000-4000-8000-000000000001',
  'Ticketera Consultoría SAP',
  '#4f46e5',
  'TCK',
  'PEN',
  'America/Lima',
  '09:00',
  '18:00',
  array[1,2,3,4,5]::smallint[],
  true
) on conflict (id) do nothing;

-- 2. Estados del flujo (Preset SAP)
insert into public.workflow_statuses (code, label, description, color, sort_order, is_default, is_closed)
values
  ('OPEN',    'Abierto',        'Ticket registrado y pendiente de asignación o inicio', '#3b82f6', 1, true,  false),
  ('DEV',     'En desarrollo',  'Consultor trabajando en análisis o configuración',     '#f59e0b', 2, false, false),
  ('TEST',    'Pruebas',        'En revisión o pruebas funcionales / QA',               '#8b5cf6', 3, false, false),
  ('PROD',    'Producción',     'Desplegado en ambiente productivo',                    '#10b981', 4, false, false),
  ('CLOSED',  'Cerrado',        'Ticket finalizado y archivado',                        '#64748b', 5, false, true)
on conflict (code) do nothing;

-- 3. Módulos SAP
insert into public.sap_modules (code, name, description, sort_order)
values
  ('CO',    'Controlling',            'Costos, centros de coste, órdenes internas y rentabilidad', 1),
  ('FI',    'Financial Accounting',   'Contabilidad general, AP, AR, activos fijos y tesorería',   2),
  ('MM',    'Materials Management',   'Compras, inventarios, maestros de materiales y proveedores',3),
  ('SD',    'Sales & Distribution',   'Ventas, facturación, precios y logística de salida',        4),
  ('PP',    'Production Planning',    'Planificación de producción, listas de materiales y MRP',   5),
  ('ABAP',  'ABAP Development',       'Desarrollos a medida, reportes, BAPIs y ampliaciones',      6),
  ('BASIS', 'Basis & Infrastructure', 'Administración técnica, transportes, roles y rendimiento',  7),
  ('HCM',   'Human Capital Mgmt',     'Recursos humanos y nómina',                                 8),
  ('PM',    'Plant Maintenance',      'Mantenimiento de planta y equipos',                         9),
  ('QM',    'Quality Management',     'Gestión de calidad e inspecciones',                        10)
on conflict (code) do nothing;

-- 4. Organizaciones / Carteras cliente
insert into public.organizations (id, code, name, currency, timezone, hourly_rate, is_active)
values
  ('11111111-1111-4111-8111-111111111101', 'METALPREN_PE', 'Metalpren PE', 'PEN', 'America/Lima',     180.00,   true),
  ('11111111-1111-4111-8111-111111111102', 'METALPREN_CL', 'Metalpren CL', 'CLP', 'America/Santiago', 45000.00, true),
  ('11111111-1111-4111-8111-111111111103', 'NGR',          'NGR',          'USD', 'America/Lima',     65.00,    true)
on conflict (code) do update set
  hourly_rate = excluded.hourly_rate,
  currency = excluded.currency,
  timezone = excluded.timezone;

-- 5. Usuarios demo (Admin, Consultores y Clientes)
insert into public.users (
  id, email, full_name, company, job_title, role, organization_id,
  currency, hourly_rate, timezone, work_start_time, work_end_time, work_days, modules, is_active
) values
  ('22222222-2222-4222-8222-222222222201', 'admin@soindus.com',       'Admin Gestor', 'Soindus',      'Gestor TI',    'admin',      null,                                   'PEN', 0.00,     'America/Lima',     '09:00', '18:00', array[1,2,3,4,5]::smallint[], array['CO','FI','MM','SD'], true),
  ('22222222-2222-4222-8222-222222222202', 'armando.koo@soindus.com', 'Armando Koo',  'Soindus',      'Consultor',    'consultant', null,                                   'PEN', 95.00,    'America/Lima',     '09:00', '18:00', array[1,2,3,4,5]::smallint[], array['CO','FI'],           true),
  ('22222222-2222-4222-8222-222222222203', 'carlos.vega@soindus.com', 'Carlos Vega',  'Soindus',      'Consultor FI', 'consultant', null,                                   'CLP', 24000.00, 'America/Santiago', '09:00', '17:30', array[1,2,3,4,5]::smallint[], array['FI','SD'],           true),
  ('22222222-2222-4222-8222-222222222204', 'luis.ramos@soindus.com',  'Luis Ramos',   'Soindus',      'Consultor MM', 'consultant', null,                                   'USD', 38.00,    'America/Lima',     '08:30', '17:30', array[1,2,3,4,5]::smallint[], array['MM','ABAP'],         true),
  ('22222222-2222-4222-8222-222222222205', 'rudi.ulloa@metalpren.pe', 'Rudi Ulloa',   'Metalpren',    'Jefe TI',      'client',     '11111111-1111-4111-8111-111111111101', 'PEN', 0.00,     'America/Lima',     '09:00', '18:00', array[1,2,3,4,5]::smallint[], array['CO','FI','MM'],      true),
  ('22222222-2222-4222-8222-222222222206', 'maria.soto@metalpren.cl', 'María Soto',   'Metalpren CL', 'Contadora',    'client',     '11111111-1111-4111-8111-111111111102', 'CLP', 0.00,     'America/Santiago', '09:00', '17:30', array[1,2,3,4,5]::smallint[], array['FI'],                true),
  ('22222222-2222-4222-8222-222222222207', 'jorge.diaz@ngr.com.pe',   'Jorge Díaz',   'NGR',          'Jefe Compras', 'client',     '11111111-1111-4111-8111-111111111103', 'USD', 0.00,     'America/Lima',     '09:00', '18:00', array[1,2,3,4,5]::smallint[], array['MM'],                true)
on conflict (email) do nothing;

-- 6. Tickets de ejemplo (3 activos + 3 archivados)
insert into public.tickets (
  id, code, title, description, ticket_type, module_code, priority,
  status_id, organization_id, assigned_to, created_by,
  estimated_hours, hours_actual, hours_billable, approval_status
) values
  (
    '33333333-3333-4333-8333-333333333142', 'TCK-142',
    'Error de imputación en centro de costo 4100',
    'Al ejecutar la liquidación de orden interna en CO aparece el error KI235 para el centro de costo 4100.',
    'FUNC', 'CO', 'HIGH',
    (select id from public.workflow_statuses where code = 'DEV'),
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222202',
    '22222222-2222-4222-8222-222222222205',
    3.00, 3.50, 3.00, 'pending_review'
  ),
  (
    '33333333-3333-4333-8333-333333333141', 'TCK-141',
    'Diferencia tipo de cambio en cierre mensual',
    'Requerimos ajustar el método de valoración FAGL_FCV para el cierre de diciembre.',
    'REQ', 'FI', 'CRITICAL',
    (select id from public.workflow_statuses where code = 'TEST'),
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-222222222203',
    '22222222-2222-4222-8222-222222222206',
    2.00, 1.50, 2.00, 'approved'
  ),
  (
    '33333333-3333-4333-8333-333333333139', 'TCK-139',
    'Guía para liberación masiva de pedidos ME28',
    'Necesitamos una guía paso a paso para los nuevos aprobadores de ME28.',
    'GUIA', 'MM', 'LOW',
    (select id from public.workflow_statuses where code = 'OPEN'),
    '11111111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-222222222204',
    '22222222-2222-4222-8222-222222222207',
    4.00, 3.00, 3.00, 'adjusted'
  ),
  (
    '33333333-3333-4333-8333-333333333101', 'TCK-101',
    'Cierre de orden interna CO período 11',
    'Regularización de liquidaciones pendientes en el período 11.',
    'FUNC', 'CO', 'MEDIUM',
    (select id from public.workflow_statuses where code = 'CLOSED'),
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222202',
    '22222222-2222-4222-8222-222222222205',
    2.50, 2.00, 2.50, 'approved'
  ),
  (
    '33333333-3333-4333-8333-333333333098', 'TCK-098',
    'Guía de usuario para carga masiva FI-GL',
    'Instructivo con plantilla Excel para asientos contables masivos.',
    'GUIA', 'FI', 'LOW',
    (select id from public.workflow_statuses where code = 'CLOSED'),
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-222222222203',
    '22222222-2222-4222-8222-222222222206',
    1.50, 1.50, 1.50, 'approved'
  ),
  (
    '33333333-3333-4333-8333-333333333094', 'TCK-094',
    'Ajuste de estrategia de liberación MM pedidos',
    'Actualización de montos y códigos de aprobación en SPRO.',
    'REQ', 'MM', 'HIGH',
    (select id from public.workflow_statuses where code = 'CLOSED'),
    '11111111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-222222222204',
    '22222222-2222-4222-8222-222222222207',
    4.00, 3.50, 4.00, 'approved'
  )
on conflict (code) do nothing;

-- 7. Participantes por ticket
insert into public.ticket_participants (ticket_id, user_id, added_by)
values
  ('33333333-3333-4333-8333-333333333142', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222201'),
  ('33333333-3333-4333-8333-333333333142', '22222222-2222-4222-8222-222222222203', '22222222-2222-4222-8222-222222222201'),
  ('33333333-3333-4333-8333-333333333142', '22222222-2222-4222-8222-222222222205', '22222222-2222-4222-8222-222222222201'),
  ('33333333-3333-4333-8333-333333333141', '22222222-2222-4222-8222-222222222203', '22222222-2222-4222-8222-222222222201'),
  ('33333333-3333-4333-8333-333333333141', '22222222-2222-4222-8222-222222222206', '22222222-2222-4222-8222-222222222201'),
  ('33333333-3333-4333-8333-333333333139', '22222222-2222-4222-8222-222222222204', '22222222-2222-4222-8222-222222222201'),
  ('33333333-3333-4333-8333-333333333139', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222201'),
  ('33333333-3333-4333-8333-333333333139', '22222222-2222-4222-8222-222222222207', '22222222-2222-4222-8222-222222222201')
on conflict do nothing;

-- 8. Mensajes del chat en tickets activos (idempotente)
insert into public.ticket_messages (id, ticket_id, sender_id, message_type, body, created_at)
values
  ('44444444-4444-4444-8444-444444444001', '33333333-3333-4333-8333-333333333142', '22222222-2222-4222-8222-222222222205', 'text',   'Al ejecutar la liquidación de orden interna en CO aparece el error KI235 para el centro de costo 4100.', '2026-12-26T14:15:00Z'),
  ('44444444-4444-4444-8444-444444444002', '33333333-3333-4333-8333-333333333142', '22222222-2222-4222-8222-222222222201', 'system', 'Sugerencia Laya: FUNC · Módulo CO · Consultores por menor carga: Armando Koo (2), Diego Salas (5).', '2026-12-26T14:15:10Z'),
  ('44444444-4444-4444-8444-444444444003', '33333333-3333-4333-8333-333333333142', '22222222-2222-4222-8222-222222222202', 'text',   'Revisé la configuración en OKB9. Podemos revisar juntos en una reunión breve.', '2026-12-27T15:42:00Z'),
  ('44444444-4444-4444-8444-444444444004', '33333333-3333-4333-8333-333333333141', '22222222-2222-4222-8222-222222222206', 'text',   'Requerimos ajustar el método de valoración FAGL_FCV para el cierre de diciembre.', '2026-12-26T18:00:00Z'),
  ('44444444-4444-4444-8444-444444444005', '33333333-3333-4333-8333-333333333141', '22222222-2222-4222-8222-222222222203', 'text',   'Orden transportada a QA. Favor validar en su horario 09:00–17:30 Chile.', '2026-12-27T14:20:00Z'),
  ('44444444-4444-4444-8444-444444444006', '33333333-3333-4333-8333-333333333139', '22222222-2222-4222-8222-222222222207', 'text',   'Necesitamos una guía paso a paso para los nuevos aprobadores de ME28.', '2026-12-25T16:30:00Z')
on conflict (id) do nothing;

-- 9. Adjunto demo de ejemplo en TCK-142 (metadatos sin binario)
insert into public.ticket_attachments (
  id, ticket_id, message_id, uploaded_by, file_name, storage_path,
  storage_provider, external_item_id, web_url, mime_type, size_bytes, extracted_text
) values (
  '55555555-5555-4555-8555-555555555001',
  '33333333-3333-4333-8333-333333333142',
  '44444444-4444-4444-8444-444444444003',
  '22222222-2222-4222-8222-222222222202',
  'check_okb9_4100.sql',
  '/Ticketera/Metalpren PE/TCK-142/check_okb9_4100.sql',
  'onedrive',
  'sim-seed-okb9-4100',
  null,
  'text/plain',
  112,
  '-- Validación centro de costo 4100' || E'\n' || 'SELECT kokrs, kostl, bukrs, kosar' || E'\n' || 'FROM csks' || E'\n' || 'WHERE kostl = ''0000004100'';'
) on conflict (id) do nothing;

-- 10. Registros de horas (3 valores: estimadas, reales consultor, facturadas cliente)
insert into public.time_entries (
  id, ticket_id, user_id, logged_by, entry_type, work_type, work_date,
  estimated_hours, hours_actual, hours_billable, approval_status, currency, notes, adjustment_reason
) values
  ('66666666-6666-4666-8666-666666666101', '33333333-3333-4333-8333-333333333142', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222202', 'manual',  'analysis',      '2026-12-26', 1.50, 1.50, 1.50, 'approved',       'PEN', 'Revisión de OKB9 y orden interna CO.', null),
  ('66666666-6666-4666-8666-666666666102', '33333333-3333-4333-8333-333333333142', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222202', 'manual',  'development',   '2026-12-28', 1.50, 2.00, 1.50, 'pending_review', 'PEN', 'Ajuste de imputación y pruebas unitarias en QA.', null),
  ('66666666-6666-4666-8666-666666666103', '33333333-3333-4333-8333-333333333141', '22222222-2222-4222-8222-222222222203', '22222222-2222-4222-8222-222222222203', 'manual',  'testing',       '2026-12-27', 2.00, 1.50, 2.00, 'approved',       'CLP', 'Validación FAGL_FCV y transporte a QA.', null),
  ('66666666-6666-4666-8666-666666666104', '33333333-3333-4333-8333-333333333139', '22222222-2222-4222-8222-222222222204', '22222222-2222-4222-8222-222222222204', 'manual',  'documentation', '2026-12-25', 3.00, 2.00, 2.00, 'adjusted',       'USD', 'Elaboración de capturas paso a paso ME28.', 'Alcance simplificado.'),
  ('66666666-6666-4666-8666-666666666105', '33333333-3333-4333-8333-333333333139', '22222222-2222-4222-8222-222222222204', '22222222-2222-4222-8222-222222222204', 'meeting', 'meeting',       '2026-12-27', 1.00, 1.00, 1.00, 'approved',       'USD', 'Reunión de alineación con aprobadores NGR.', null),
  ('66666666-6666-4666-8666-666666666106', '33333333-3333-4333-8333-333333333101', '22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222202', 'manual',  'support',       '2026-12-10', 2.50, 2.00, 2.50, 'approved',       'PEN', 'Cierre período 11 en CO.', null),
  ('66666666-6666-4666-8666-666666666107', '33333333-3333-4333-8333-333333333098', '22222222-2222-4222-8222-222222222203', '22222222-2222-4222-8222-222222222203', 'manual',  'documentation', '2026-12-04', 1.50, 1.50, 1.50, 'approved',       'CLP', 'Guía de carga masiva FI-GL.', null),
  ('66666666-6666-4666-8666-666666666108', '33333333-3333-4333-8333-333333333094', '22222222-2222-4222-8222-222222222204', '22222222-2222-4222-8222-222222222204', 'manual',  'development',   '2026-11-28', 4.00, 3.50, 4.00, 'approved',       'USD', 'Estrategia de liberación MM pedidos.', null)
on conflict (id) do nothing;
