'use client';

import { useEffect, useState } from 'react';
import { X, FileText, Download, FileSpreadsheet, Presentation, Code2 } from 'lucide-react';

export interface ChatAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  url: string;
  textContent?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isTextLike(file: ChatAttachment): boolean {
  const t = file.type.toLowerCase();
  const n = file.name.toLowerCase();
  return (
    t.startsWith('text/') ||
    t.includes('json') ||
    t.includes('javascript') ||
    t.includes('xml') ||
    /\.(ts|tsx|js|jsx|py|sql|abap|sh|md|csv|txt|json|yml|yaml|env|log)$/.test(n)
  );
}

export function FileViewerModal({
  file,
  onClose,
}: {
  file: ChatAttachment | null;
  onClose: () => void;
}) {
  const [loadedText, setLoadedText] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setLoadedText(null);
      return;
    }
    if (file.textContent !== undefined) {
      setLoadedText(file.textContent);
      return;
    }
    if (isTextLike(file)) {
      fetch(file.url)
        .then((r) => r.text())
        .then((txt) => setLoadedText(txt.slice(0, 100_000)))
        .catch(() => setLoadedText('No se pudo previsualizar este archivo de texto.'));
    } else {
      setLoadedText(null);
    }
  }, [file]);

  if (!file) return null;

  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name);
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isText = isTextLike(file);
  const isExcel = /\.(xlsx?|ods)$/i.test(file.name);
  const isPpt = /\.(pptx?|odp)$/i.test(file.name);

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
            <a
              href={file.url}
              download={file.name}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Descargar</span>
            </a>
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

        <div className="flex-1 overflow-auto p-4 bg-[var(--bg)] flex items-center justify-center min-h-[260px]">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={file.url}
              alt={file.name}
              className="max-w-full max-h-[72dvh] rounded-lg object-contain"
            />
          ) : isPdf ? (
            <iframe
              src={file.url}
              title={file.name}
              className="w-full h-[70dvh] rounded-lg border border-[var(--border)] bg-white"
            />
          ) : isText ? (
            <div className="w-full h-full max-h-[70dvh] overflow-auto rounded-lg border border-[var(--border)] bg-slate-950 text-slate-100 p-4">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-2">
                <Code2 className="h-3.5 w-3.5" />
                <span>Vista previa de código / texto</span>
              </div>
              <pre className="text-xs font-mono whitespace-pre-wrap break-words leading-relaxed">
                {loadedText ?? 'Cargando contenido...'}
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
                href={file.url}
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
