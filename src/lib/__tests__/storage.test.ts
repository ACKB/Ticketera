import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildStoragePath,
  getStorageProvider,
  isSimulatedUrl,
  isStorageConfigured,
  resolveEffectiveStorageProvider,
  resolveOneDriveTarget,
  sanitizePathSegment,
  saveAttachmentMetadata,
  uploadAttachment,
} from '../storage.ts';

const ENV_KEYS = [
  'STORAGE_PROVIDER',
  'MS_TENANT_ID',
  'MS_CLIENT_ID',
  'MS_CLIENT_SECRET',
  'MS_ORGANIZER_USER_ID',
  'MS_ONEDRIVE_USER_ID',
  'MS_ONEDRIVE_DRIVE_ID',
  'MS_SHAREPOINT_SITE_ID',
  'MS_SHAREPOINT_DRIVE_ID',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_STORAGE_BUCKET',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET_NAME',
  'R2_PUBLIC_URL',
] as const;

const originalEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const originalFetch = globalThis.fetch;

function clearStorageEnv() {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of ENV_KEYS) {
    const val = originalEnv[key];
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
});

describe('storage provider configuration', () => {
  it('defaults to onedrive and supports supabase and r2', () => {
    clearStorageEnv();
    assert.equal(getStorageProvider(), 'onedrive');

    process.env.STORAGE_PROVIDER = 'SUPABASE';
    assert.equal(getStorageProvider(), 'supabase');

    process.env.STORAGE_PROVIDER = 'r2';
    assert.equal(getStorageProvider(), 'r2');

    process.env.STORAGE_PROVIDER = 'invalid-provider';
    assert.throws(() => getStorageProvider(), /Invalid STORAGE_PROVIDER/);
  });

  it('builds sanitized /Ticketera/{org}/{ticket_number}/{file_name} paths', () => {
    assert.equal(sanitizePathSegment('a/b:c*d?e#f%g'), 'a_b_c_d_e_f_g');
    const built = buildStoragePath('Metalpren PE', 'TCK-142', '../reporte:final?.pdf');
    assert.equal(built.storagePath, '/Ticketera/Metalpren PE/TCK-142/__reporte_final_.pdf');
    assert.equal(built.safeOrg, 'Metalpren PE');
    assert.equal(built.safeTicket, 'TCK-142');
    assert.equal(built.safeFileName, '__reporte_final_.pdf');
  });

  it('prioritizes SharePoint drive, then SharePoint site, then OneDrive user (ignoring me)', () => {
    clearStorageEnv();
    assert.equal(resolveOneDriveTarget(), null);

    process.env.MS_ORGANIZER_USER_ID = 'me';
    assert.equal(resolveOneDriveTarget(), null);

    process.env.MS_ONEDRIVE_USER_ID = 'soporte@empresa.com';
    assert.deepEqual(resolveOneDriveTarget(), {
      driveBaseUrl: 'https://graph.microsoft.com/v1.0/users/soporte%40empresa.com/drive',
      isSharePoint: false,
    });

    process.env.MS_SHAREPOINT_SITE_ID = 'contoso.sharepoint.com,site-1,web-1';
    assert.deepEqual(resolveOneDriveTarget(), {
      driveBaseUrl:
        'https://graph.microsoft.com/v1.0/sites/contoso.sharepoint.com%2Csite-1%2Cweb-1/drive',
      isSharePoint: true,
    });

    process.env.MS_SHAREPOINT_DRIVE_ID = 'drv-sharepoint-123';
    assert.deepEqual(resolveOneDriveTarget(), {
      driveBaseUrl: 'https://graph.microsoft.com/v1.0/drives/drv-sharepoint-123',
      isSharePoint: true,
    });
  });

  it('auto-selects supabase when STORAGE_PROVIDER and M365 are unset, and detects simulated URLs', () => {
    clearStorageEnv();
    assert.equal(resolveEffectiveStorageProvider(), 'onedrive');

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
    assert.equal(resolveEffectiveStorageProvider(), 'supabase');

    process.env.STORAGE_PROVIDER = 'onedrive';
    assert.equal(resolveEffectiveStorageProvider(), 'onedrive');

    assert.equal(
      isSimulatedUrl('https://onedrive.live.com/simulated/root:/Ticketera/a/b.md'),
      true
    );
    assert.equal(isSimulatedUrl('https://my-bucket.r2.local/Ticketera/a/b.pdf'), true);
    assert.equal(isSimulatedUrl('https://example.supabase.co/storage/v1/object/sign/b/a.pdf'), false);
    assert.equal(isSimulatedUrl(''), false);
  });
});

describe('uploadAttachment simulated fallbacks', () => {
  it('falls back cleanly to simulated mode when M365 credentials are missing', async () => {
    clearStorageEnv();
    assert.equal(isStorageConfigured('onedrive'), false);

    const result = await uploadAttachment({
      org: 'Metalpren PE',
      ticketNumber: 'TCK-142',
      fileName: 'check_okb9.sql',
      content: Buffer.from('SELECT 1;'),
      mimeType: 'text/plain',
    });

    assert.equal(result.mode, 'simulated');
    assert.equal(result.storageProvider, 'onedrive');
    assert.equal(result.storagePath, '/Ticketera/Metalpren PE/TCK-142/check_okb9.sql');
    assert.equal(result.sizeBytes, 9);
    assert.match(result.externalItemId, /^sim-onedrive-/);
    assert.match(result.webUrl, /^https:\/\/onedrive\.live\.com\/simulated\//);
    assert.ok(result.reason);
  });

  it('falls back cleanly for supabase and r2 when their credentials are absent', async () => {
    clearStorageEnv();

    const supa = await uploadAttachment({
      provider: 'supabase',
      org: 'NGR',
      ticketNumber: 'TCK-139',
      fileName: 'guia.pdf',
      content: Buffer.from('%PDF-1.7'),
      mimeType: 'application/pdf',
    });
    assert.equal(supa.mode, 'simulated');
    assert.equal(supa.storageProvider, 'supabase');
    assert.match(supa.externalItemId, /^sim-supabase-/);

    const r2 = await uploadAttachment({
      provider: 'r2',
      org: 'NGR',
      ticketNumber: 'TCK-139',
      fileName: 'guia.pdf',
      content: Buffer.from('%PDF-1.7'),
      mimeType: 'application/pdf',
    });
    assert.equal(r2.mode, 'simulated');
    assert.equal(r2.storageProvider, 'r2');
    assert.match(r2.externalItemId, /^sim-r2-/);
  });
});

describe('uploadAttachment live Graph & R2 adapters (mocked fetch)', () => {
  it('uploads small files to OneDrive / SharePoint via Microsoft Graph API', async () => {
    clearStorageEnv();
    process.env.MS_TENANT_ID = 'tenant-1';
    process.env.MS_CLIENT_ID = 'client-1';
    process.env.MS_CLIENT_SECRET = 'secret-1';
    process.env.MS_SHAREPOINT_DRIVE_ID = 'drive-sp-99';

    const calls: Array<{ url: string; method?: string; auth?: string | null }> = [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      const headers = new Headers(init?.headers);
      calls.push({ url: urlStr, method: init?.method, auth: headers.get('Authorization') });

      if (urlStr.includes('/oauth2/v2.0/token')) {
        return new Response(JSON.stringify({ access_token: 'tok-abc' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          id: '01ABCDEF123456',
          webUrl: 'https://contoso.sharepoint.com/sites/ticketera/reporte.pdf',
        }),
        { status: 201 }
      );
    }) as typeof fetch;

    const result = await uploadAttachment({
      org: 'Metalpren CL',
      ticketNumber: 'TCK-141',
      fileName: 'reporte.pdf',
      content: Buffer.from('pdf-bytes'),
      mimeType: 'application/pdf',
    });

    assert.equal(result.mode, 'live');
    assert.equal(result.storageProvider, 'onedrive');
    assert.equal(result.externalItemId, '01ABCDEF123456');
    assert.equal(result.webUrl, 'https://contoso.sharepoint.com/sites/ticketera/reporte.pdf');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].method, 'PUT');
    assert.equal(calls[1].auth, 'Bearer tok-abc');
    assert.equal(
      calls[1].url,
      'https://graph.microsoft.com/v1.0/drives/drive-sp-99/root:/Ticketera/Metalpren%20CL/TCK-141/reporte.pdf:/content'
    );
  });

  it('signs and uploads files to Cloudflare R2 with SigV4', async () => {
    clearStorageEnv();
    process.env.STORAGE_PROVIDER = 'r2';
    process.env.R2_ACCOUNT_ID = 'acct123';
    process.env.R2_ACCESS_KEY_ID = 'ak123';
    process.env.R2_SECRET_ACCESS_KEY = 'sk123';
    process.env.R2_BUCKET_NAME = 'my-bucket';
    process.env.R2_PUBLIC_URL = 'https://files.example.com';

    let seenUrl = '';
    let seenAuth = '';
    let seenHash = '';
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(url);
      const headers = new Headers(init?.headers);
      seenAuth = headers.get('Authorization') ?? '';
      seenHash = headers.get('x-amz-content-sha256') ?? '';
      return new Response('', { status: 200, headers: { etag: '"etag-xyz"' } });
    }) as typeof fetch;

    const result = await uploadAttachment({
      org: 'NGR',
      ticketNumber: 'TCK-200',
      fileName: 'matriz.xlsx',
      content: Buffer.from('excel-bytes'),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    assert.equal(result.mode, 'live');
    assert.equal(result.storageProvider, 'r2');
    assert.equal(result.externalItemId, 'etag-xyz');
    assert.equal(result.webUrl, 'https://files.example.com/Ticketera/NGR/TCK-200/matriz.xlsx');
    assert.equal(seenUrl, 'https://acct123.r2.cloudflarestorage.com/my-bucket/Ticketera/NGR/TCK-200/matriz.xlsx');
    assert.match(seenAuth, /^AWS4-HMAC-SHA256 Credential=ak123\//);
    assert.equal(seenHash.length, 64);
  });
});

describe('saveAttachmentMetadata', () => {
  it('saves only metadata fields in ticket_attachments via Supabase client', async () => {
    let insertedTable = '';
    let insertedRow: Record<string, unknown> | null = null;

    const fakeSupabase = {
      from(table: string) {
        insertedTable = table;
        return {
          insert(row: Record<string, unknown>) {
            insertedRow = row;
            return {
              select() {
                return {
                  async single() {
                    return { data: { id: 'att-uuid-1', ...row }, error: null };
                  },
                };
              },
            };
          },
        };
      },
    } as unknown as SupabaseClient;

    const res = await saveAttachmentMetadata({
      ticketId: 'ticket-uuid-1',
      uploadedBy: 'user-uuid-1',
      messageId: null,
      extractedText: 'validación centro costo',
      supabaseClient: fakeSupabase,
      upload: {
        mode: 'live',
        storageProvider: 'onedrive',
        storagePath: '/Ticketera/Metalpren PE/TCK-142/check.sql',
        fileName: 'check.sql',
        mimeType: 'text/plain',
        sizeBytes: 42,
        externalItemId: 'item-123',
        webUrl: 'https://contoso.sharepoint.com/check.sql',
      },
    });

    assert.equal(res.saved, true);
    assert.equal(res.mode, 'live');
    assert.equal(insertedTable, 'ticket_attachments');
    assert.ok(insertedRow);
    assert.equal(insertedRow.storage_provider, 'onedrive');
    assert.equal(insertedRow.external_item_id, 'item-123');
    assert.equal(insertedRow.web_url, 'https://contoso.sharepoint.com/check.sql');
    assert.equal('content' in insertedRow, false);
  });

  it('returns simulated result cleanly when Supabase client is null', async () => {
    clearStorageEnv();
    const res = await saveAttachmentMetadata({
      ticketId: 'ticket-uuid-1',
      uploadedBy: 'user-uuid-1',
      supabaseClient: null,
      upload: {
        mode: 'simulated',
        storageProvider: 'onedrive',
        storagePath: '/Ticketera/Metalpren PE/TCK-142/check.sql',
        fileName: 'check.sql',
        mimeType: 'text/plain',
        sizeBytes: 42,
        externalItemId: 'sim-onedrive-abc',
        webUrl: 'https://onedrive.live.com/simulated/check.sql',
      },
    });

    assert.equal(res.saved, false);
    assert.equal(res.mode, 'simulated');
    assert.equal(res.record.storage_provider, 'onedrive');
  });
});
