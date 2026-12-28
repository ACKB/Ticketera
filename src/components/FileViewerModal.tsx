'use client';

import { useEffect, useState } from 'react';
import {
  X,
  FileText,
  Download,
  FileSpreadsheet,
  Presentation,
  Code2,
  ExternalLink,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { authFetch } from '@/lib/auth-client';
import {
  extractGoogleDriveFileId,
  formatBytes,
  getGoogleDrivePreviewUrls,
  isImageAttachment,
  isPdfAttachment,
  isTextAttachment,
} from '@/lib/chat-helpers';

export interface ChatAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  url: string;
  textContent?: string;
  storageProvider?: string;
  storagePath?: string;
  externalItemId?: string;
  proxyUrl?: string;
  thumbnailUrl?: string;
  embedUrl?: string;
  downloadUrl?: string;
  unavailable?: boolean;
}

function isSimulatedOrMissing(file: ChatAttachment): boolean {
  if (file.storageProvider === 'gdrive') {
    const driveId = extractGoogleDriveFileId({
      externalItemId: file.externalItemId,
      webUrl: file.url,
    });
    if (driveId) return false;
  }
  if (file.unavailable || !file.url) return true;
  return /\/simulated\//i.test(file.url);
}

function getGoogleTokenHeader(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const token = sessionStorage.getItem('ticketera_google_provider_token')?.trim() || '';
  return token ? { 'x-google-provider-token': token } : {};
}

type DriveStage = 'proxy' | 'thumbnail' | 'embed' | 'failed';

export function FileViewerModal({
  file,
  onClose,
}: {
  file: ChatAttachment | null;
  onClose: () => void;
}) {
  const [loadedText, setLoadedText] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [driveBlobUrl, setDriveBlobUrl] = useState<string | null>(null);
  const [driveStage, setDriveStage] = useState<DriveStage>('proxy');
  const [driveLoading, setDriveLoading] = useState(false);

  const driveFileId = file
    ? file.storageProvider === 'gdrive' || /drive\.google\.com/i.test(file.url)
      ? extractGoogleDriveFileId({ externalItemId: file.externalItemId, webUrl: file.url })
      : null
    : null;
  const driveUrls = driveFileId ? getGoogleDrivePreviewUrls(driveFileId) : null;
  const proxyUrl =
    file && driveFileId ? file.proxyUrl || `/api/attachments/${encodeURIComponent(file.id)}/content` : null;
  const thumbnailUrl = file?.thumbnailUrl || driveUrls?.thumbnailUrl || '';
  const embedUrl = file?.embedUrl || driveUrls?.embedPreviewUrl || '';
  const downloadUrl =
    file && driveFileId
      ? file.downloadUrl || driveUrls?.downloadUrl || file.url
      : file?.url || '';

  useEffect(() => {
    let cancelled = false;
    let createdObjectUrl: string | null = null;

    setLoadedText(null);
    setLoadError(null);
    setDriveBlobUrl(null);
    setDriveLoading(false);

    if (!file) return;

    const isImg = isImageAttachment(file);
    const isTxt = isTextAttachment(file);

    if (isTxt && file.textContent !== undefined) {
      setLoadedText(file.textContent);
      return;
    }

    // Google Drive: intentar proxy alt=media autenticado primero; si falla, caer a thumbnail / iframe preview
    if (driveFileId && proxyUrl) {
      if (isImg) {
        setDriveStage('proxy');
        setDriveLoading(true);
        authFetch(proxyUrl, { headers: getGoogleTokenHeader() })
          .then(async (res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const blob = await res.blob();
            if (!blob.type.startsWith('image/') && !blob.size) {
              throw new Error('Respuesta no válida');
            }
            createdObjectUrl = URL.createObjectURL(blob);
            if (!cancelled) {
              setDriveBlobUrl(createdObjectUrl);
              setDriveLoading(false);
            }
          })
          .catch(() => {
            if (!cancelled) {
              setDriveLoading(false);
              setDriveStage(thumbnailUrl ? 'thumbnail' : 'embed');
            }
          });
        return () => {
          cancelled = true;
          if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
        };
      }

      if (isTxt) {
        setDriveStage('proxy');
        setDriveLoading(true);
        authFetch(proxyUrl, { headers: getGoogleTokenHeader() })
          .then(async (res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.text();
          })
          .then((txt) => {
            if (!cancelled) {
              setLoadedText(txt.slice(0, 200_000));
              setDriveLoading(false);
            }
          })
          .catch(() => {
            if (!cancelled) {
              setDriveLoading(false);
              setDriveStage('embed');
            }
          });
        return () => {
          cancelled = true;
        };
      }

      setDriveStage('embed');
      return;
    }

    if (isTxt) {
      if (isSimulatedOrMissing(file)) {
        setLoadError(
          'Este archivo se adjuntó antes de activar el almacenamiento real, por lo que no se guardó su contenido. Vuelve a subirlo para visualizarlo.'
        );
        return;
      }
      fetch(file.url)
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        })
        .then((txt) => {
          if (!cancelled) setLoadedText(txt.slice(0, 200_000));
        })
        .catch(() => {
          if (!cancelled) {
            setLoadError(
              'No se pudo cargar el contenido de este archivo. Intenta descargarlo o volver a subirlo.'
            );
          }
        });
    }

    return () => {
      cancelled = true;
      if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
    };
  }, [file, driveFileId, proxyUrl, thumbnailUrl]);

  if (!file) return null;

  const missing = isSimulatedOrMissing(file);
  const hasRealUrl = !missing && Boolean(file.url || downloadUrl);
  const isImage = isImageAttachment(file);
  const isPdf = isPdfAttachment(file);
  const isText = isTextAttachment(file);
  const isExcel = /\.(xlsx?|ods)$/i.test(file.name);
  const isPpt = /\.(pptx?|odp)$/i.test(file.name);
  const isDrive = Boolean(driveFileId);
  const openUrl = driveUrls?.viewUrl && (!file.url || /\/simulated\//i.test(file.url))
    ? driveUrls.viewUrl
    : file.url;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88dvh] flex flex-col rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-4 h-12 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
            <span className="text-sm font-medium truncate">{file.name}</span>
            <span className="text-[11px] text-[var(--text-muted)] shrink-0">
              {formatBytes(file.size)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {hasRealUrl && openUrl && !openUrl.startsWith('data:') && (
              <a
                href={openUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Abrir</span>
              </a>
            )}
            {hasRealUrl && downloadUrl && (
              <a
                href={downloadUrl}
                download={file.name}
                target={isDrive ? '_blank' : undefined}
                rel={isDrive ? 'noopener noreferrer' : undefined}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Descargar</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar visor"
              className="p-1.5 rounded-md hover:bg-[var(--surface-muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-auto p-4 bg-[var(--bg)] flex flex-col items-center justify-center min-h-[260px] gap-3">
          {isText && (file.textContent !== undefined || (isDrive && loadedText !== null)) ? (
            <div className="w-full h-full max-h-[70dvh] overflow-auto rounded-lg border border-[var(--border)] bg-slate-950 text-slate-100 p-4">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-2">
                <Code2 className="h-3.5 w-3.5" />
                <span>Vista previa de código / texto</span>
              </div>
              <pre className="text-xs font-mono whitespace-pre-wrap break-words leading-relaxed">
                {loadedText ?? file.textContent}
              </pre>
            </div>
          ) : missing ? (
            <div className="text-center space-y-3 p-6 max-w-md">
              <div className="mx-auto h-12 w-12 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <div className="text-sm font-semibold">{file.name}</div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {loadError ||
                    'Este archivo no tiene un respaldo almacenado (se adjuntó antes de activar el almacenamiento real o superó el límite anterior de 4.5 MB). Vuelve a subirlo ahora para visualizarlo y descargarlo.'}
                </p>
              </div>
            </div>
          ) : isDrive && isImage ? (
            driveLoading ? (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                <span>Cargando imagen de Google Drive...</span>
              </div>
            ) : driveStage === 'proxy' && driveBlobUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={driveBlobUrl}
                alt={file.name}
                className="max-w-full max-h-[72dvh] rounded-lg object-contain bg-white/5"
              />
            ) : driveStage === 'thumbnail' && thumbnailUrl ? (
              <div className="w-full flex flex-col items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={thumbnailUrl}
                  alt={file.name}
                  onError={() => setDriveStage('embed')}
                  className="max-w-full max-h-[68dvh] rounded-lg object-contain bg-white/5"
                />
                <span className="text-[11px] text-[var(--text-muted)]">
                  Vista previa de Google Drive. Si no se ve nítida, usa &quot;Abrir&quot; o &quot;Descargar&quot;.
                </span>
              </div>
            ) : embedUrl ? (
              <div className="w-full flex flex-col gap-2">
                <iframe
                  src={embedUrl}
                  title={file.name}
                  allow="autoplay"
                  className="w-full h-[68dvh] rounded-lg border border-[var(--border)] bg-white"
                />
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] px-1">
                  <span>Mostrando vista previa integrada de Google Drive.</span>
                  <a
                    href={openUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium shrink-0 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Abrir en Drive
                  </a>
                </div>
              </div>
            ) : null
          ) : isDrive && embedUrl ? (
            driveLoading ? (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                <span>Cargando archivo de Google Drive...</span>
              </div>
            ) : (
              <div className="w-full flex flex-col gap-2">
                <iframe
                  src={embedUrl}
                  title={file.name}
                  allow="autoplay"
                  className="w-full h-[68dvh] rounded-lg border border-[var(--border)] bg-white"
                />
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] px-1">
                  <span>Vista previa integrada de Google Drive (requiere sesión Google con permiso de lectura).</span>
                  <a
                    href={openUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium shrink-0 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Abrir en Drive
                  </a>
                </div>
              </div>
            )
          ) : isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={file.url}
              alt={file.name}
              className="max-w-full max-h-[72dvh] rounded-lg object-contain"
            />
          ) : isPdf ? (
            <div className="w-full flex flex-col gap-2">
              <iframe
                src={file.url}
                title={file.name}
                className="w-full h-[68dvh] rounded-lg border border-[var(--border)] bg-white"
              />
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] px-1">
                <span>Si tu navegador móvil no renderiza PDFs incrustados, ábrelo en pestaña nueva.</span>
                <a
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium shrink-0 hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  Abrir PDF
                </a>
              </div>
            </div>
          ) : isText ? (
            <div className="w-full h-full max-h-[70dvh] overflow-auto rounded-lg border border-[var(--border)] bg-slate-950 text-slate-100 p-4">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-2">
                <Code2 className="h-3.5 w-3.5" />
                <span>Vista previa de código / texto</span>
              </div>
              <pre className="text-xs font-mono whitespace-pre-wrap break-words leading-relaxed">
                {loadError ?? loadedText ?? 'Cargando contenido...'}
              </pre>
            </div>
          ) : (
            <div className="text-center space-y-3 p-6 max-w-sm">
              <div className="mx-auto h-12 w-12 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-600">
                {isExcel ? (
                  <FileSpreadsheet className="h-6 w-6" />
                ) : isPpt ? (
                  <Presentation className="h-6 w-6" />
                ) : (
                  <FileText className="h-6 w-6" />
                )}
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold">{file.name}</div>
                <p className="text-xs text-[var(--text-muted)]">
                  Este formato ({isExcel ? 'Excel' : isPpt ? 'PowerPoint' : 'binario'}) no se renderiza de forma nativa en el navegador. Puedes descargarlo si necesitas editarlo o abrirlo localmente.
                </p>
              </div>
              <a
                href={downloadUrl}
                download={file.name}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar archivo
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
