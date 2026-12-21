import React, { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  Info,
  Smartphone,
  X,
} from 'lucide-react';

interface MobileAppInstallBannerProps {
  isVisible: boolean;
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  isInIframe: boolean;
  onInstall: () => Promise<boolean>;
}

export const MobileAppInstallBanner: React.FC<MobileAppInstallBannerProps> = ({
  isVisible,
  isInstalled,
  isInstallable,
  isIOS,
  isInIframe,
  onInstall,
}) => {
  const [dismissed, setDismissed] = useState(false);
  const [showApkInfoModal, setShowApkInfoModal] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);
  const [hasApkFile, setHasApkFile] = useState(false);

  // Check if a compiled Android .apk binary is hosted at /cotta-neumaticos.apk
  useEffect(() => {
    let active = true;
    fetch('/cotta-neumaticos.apk', { method: 'HEAD' })
      .then((res) => {
        if (!active) return;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        setHasApkFile(res.ok && !ct.includes('text/html'));
      })
      .catch(() => {
        if (active) setHasApkFile(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Re-show banner each time the lateral menu is reopened while not running inside the app
  useEffect(() => {
    if (isVisible) {
      setDismissed(false);
    } else {
      setShowApkInfoModal(false);
    }
  }, [isVisible]);

  // Hide completely when running inside the installed app
  if (isInstalled || !isVisible) {
    return null;
  }

  const handlePrimaryAction = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (hasApkFile) {
      const link = document.createElement('a');
      link.href = '/cotta-neumaticos.apk';
      link.download = 'COTTA-Neumaticos.apk';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    if (isInstallable) {
      setIsPrompting(true);
      try {
        const accepted = await onInstall();
        if (accepted) {
          window.dispatchEvent(
            new CustomEvent('notify-toast', {
              detail: {
                type: 'success',
                message: '¡COTTA Neumáticos instalada como aplicación!',
              },
            })
          );
        }
      } finally {
        setIsPrompting(false);
      }
      return;
    }

    setShowApkInfoModal(true);
  };

  const directAppUrl =
    typeof window !== 'undefined' ? window.location.href : '';

  return (
    <>
      {/* Cartel flotante inferior derecho cuando se abre el menú lateral fuera de la app */}
      {!dismissed && (
        <div
          data-keep-light="true"
          role="dialog"
          aria-label="Instalar aplicación"
          onClick={(e) => e.stopPropagation()}
          className="md:hidden fixed bottom-4 right-3 z-[60] w-[260px] max-w-[calc(100vw-24px)] bg-white text-slate-900 border-2 border-emerald-500 rounded-2xl p-3.5 shadow-[0_16px_40px_rgba(15,23,42,0.45)] animate-slideUp"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 leading-tight truncate">
                  No estás en la App
                </p>
                <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                  {hasApkFile
                    ? 'Descargá e instalá el APK'
                    : 'Instalá COTTA como aplicación'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDismissed(true);
              }}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
              aria-label="Cerrar aviso de aplicación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handlePrimaryAction}
            disabled={isPrompting}
            className="mt-3 w-full min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition-all"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>
              {isPrompting
                ? 'Instalando aplicación...'
                : hasApkFile
                ? 'Descargar App (.APK)'
                : isInstallable
                ? 'Instalar aplicación'
                : 'Descargar App (.APK)'}
            </span>
          </button>
        </div>
      )}

      {/* Aviso técnico honesto si no existe binario .APK compilado ni instalador directo */}
      {showApkInfoModal && (
        <div
          className="md:hidden fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) setShowApkInfoModal(false);
          }}
        >
          <div
            data-keep-light="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl p-4 space-y-3.5 animate-slideUp"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Info className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 leading-tight">
                    Archivo .APK aún no compilado
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isIOS ? 'iOS no admite archivos APK' : 'Requiere compilación Android'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowApkInfoModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                aria-label="Cerrar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2 leading-relaxed">
              <p>
                Este servidor web no cuenta con Android SDK / Gradle para compilar el binario <strong>.apk</strong> automáticamente.
              </p>
              <p>
                Para habilitar la descarga directa del APK desde este botón, compilá el proyecto con Capacitor/Android Studio (o PWABuilder) y guardá el archivo en{' '}
                <code className="px-1 py-0.5 rounded bg-slate-200 text-slate-900 font-mono text-[11px]">
                  public/cotta-neumaticos.apk
                </code>
                .
              </p>
            </div>

            {isInIframe && directAppUrl && (
              <a
                href={directAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                <span>Abrir fuera de vista previa</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setShowApkInfoModal(false)}
              className="w-full min-h-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </>
  );
};
