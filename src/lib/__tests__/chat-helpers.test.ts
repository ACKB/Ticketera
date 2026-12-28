import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractGoogleDriveFileId,
  formatBytes,
  getGoogleDrivePreviewUrls,
  isImageAttachment,
  isOwnMessage,
} from '../chat-helpers.ts';

describe('isOwnMessage alignment', () => {
  it('aligns messages strictly by senderId for all roles including client', () => {
    const client = { id: 'user-client-1', email: 'celulary6ii@gmail.com' };
    const consultant = { id: 'user-cons-1', email: 'akoobenavides@gmail.com' };

    assert.equal(
      isOwnMessage({ senderId: 'user-client-1', role: 'client' }, client),
      true
    );
    assert.equal(
      isOwnMessage({ senderId: 'user-cons-1', role: 'consultant' }, client),
      false
    );
    assert.equal(
      isOwnMessage({ senderId: 'user-cons-1', role: 'consultant' }, consultant),
      true
    );
    assert.equal(
      isOwnMessage({ senderId: 'user-client-1', role: 'client' }, consultant),
      false
    );
  });

  it('falls back to case-insensitive email match when senderId is missing', () => {
    const user = { id: '', email: 'CelularY6II@gmail.com' };
    assert.equal(
      isOwnMessage({ senderEmail: 'celulary6ii@gmail.com', role: 'client' }, user),
      true
    );
    assert.equal(
      isOwnMessage({ senderEmail: 'otro@empresa.com', role: 'client' }, user),
      false
    );
  });

  it('never marks system messages as own messages', () => {
    const admin = { id: 'user-admin', email: 'admin@soindus.com' };
    assert.equal(
      isOwnMessage({ senderId: 'user-admin', role: 'system' }, admin),
      false
    );
    assert.equal(isOwnMessage({ senderId: 'user-admin', role: 'consultant' }, null), false);
  });
});

describe('Google Drive preview URL helpers', () => {
  it('extracts file ID from externalItemId or webViewLink and ignores simulated IDs', () => {
    assert.equal(
      extractGoogleDriveFileId({
        externalItemId: '1sVSpDSrFIJxSqyQ4GU5gymSv2Cv0jA6J',
        webUrl: 'https://drive.google.com/file/d/other/view',
      }),
      '1sVSpDSrFIJxSqyQ4GU5gymSv2Cv0jA6J'
    );
    assert.equal(
      extractGoogleDriveFileId({
        externalItemId: null,
        webUrl: 'https://drive.google.com/file/d/1oryabVnFddb_lNYCdrfFL1xK5XH-fl-5/view?usp=drivesdk',
      }),
      '1oryabVnFddb_lNYCdrfFL1xK5XH-fl-5'
    );
    assert.equal(
      extractGoogleDriveFileId({
        externalItemId: 'sim-gdrive-1234',
        webUrl: 'https://drive.google.com/simulated/Ticketera/TCK-142/usuario.png',
      }),
      null
    );
  });

  it('builds crisp thumbnail, embed preview, download, and view URLs', () => {
    const urls = getGoogleDrivePreviewUrls('abc-123');
    assert.equal(urls.thumbnailUrl, 'https://drive.google.com/thumbnail?id=abc-123&sz=w1600');
    assert.equal(urls.embedPreviewUrl, 'https://drive.google.com/file/d/abc-123/preview');
    assert.equal(urls.downloadUrl, 'https://drive.google.com/uc?export=download&id=abc-123');
    assert.equal(urls.viewUrl, 'https://drive.google.com/file/d/abc-123/view');
  });
});

describe('formatBytes & isImageAttachment', () => {
  it('formats B, KB, and MB clearly', () => {
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(1536), '1.5 KB');
    assert.equal(formatBytes(2.5 * 1024 * 1024), '2.5 MB');
  });

  it('detects image attachments by MIME type or extension', () => {
    assert.equal(isImageAttachment({ type: 'image/png', name: 'usuario.png' }), true);
    assert.equal(isImageAttachment({ type: 'application/octet-stream', name: 'foto.JPG' }), true);
    assert.equal(isImageAttachment({ type: 'application/pdf', name: 'doc.pdf' }), false);
  });
});
