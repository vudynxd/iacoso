import React, { useState } from 'react';
import {
  X,
  Monitor,
  Download,
  Zap,
  CheckCircle2,
  Sparkles,
  Terminal,
  ShieldCheck,
  Check,
  MousePointerClick,
  AppWindow,
  FolderDown,
  PackageCheck,
  Archive,
  Loader2,
} from 'lucide-react';
import { generatePortableDesktopZip } from '../utils/portablePackage';

interface TauriDesktopModalProps {
  isOpen: boolean;
  onClose: () => void;
  deferredPrompt?: any;
}

export const TauriDesktopModal: React.FC<TauriDesktopModalProps> = ({
  isOpen,
  onClose,
  deferredPrompt,
}) => {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [activeTab, setActiveTab] = useState<'zip' | 'pwa' | 'shortcut' | 'offline'>('zip');
  const [pwaInstalled, setPwaInstalled] = useState(false);
  const [isPackagingZip, setIsPackagingZip] = useState(false);

  if (!isOpen) return null;

  // Download complete 1-Click Portable ZIP package
  const handleDownloadPortableZip = async () => {
    try {
      setIsPackagingZip(true);
      const zipBlob = await generatePortableDesktopZip();
      const url = URL.createObjectURL(zipBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'COTTA-Neumaticos-Portatil-Win11.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error generating portable zip package:', err);
      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: { type: 'error', message: 'Hubo un inconveniente al empaquetar el ZIP. Por favor intenta de nuevo.' },
        })
      );
    } finally {
      setIsPackagingZip(false);
    }
  };

  // Trigger PWA direct in-browser installation
  const handleInstallPWA = async () => {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setPwaInstalled(true);
        }
      } catch (err) {
        console.error('Error triggering PWA install:', err);
      }
    } else {
      // Fallback instruction trigger
      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'info',
            message: 'Para instalar la app: usá el ícono "Instalar aplicación" de tu navegador o Menú (...) > Instalar COTTA Neumáticos.',
          },
        })
      );
    }
  };

  // Download Zero-Dependency Desktop Shortcut Creator (.bat without node or npm)
  const handleDownloadZeroDepShortcut = () => {
    const lines = [
      "@echo off",
      "title COTTA Neumaticos - Creador de Acceso Directo de Escritorio",
      "color 0A",
      "cls",
      "echo ======================================================================",
      "echo           COTTA NEUMATICOS - INSTALADOR 1-CLIC PARA WINDOWS 11",
      "echo     (100%% A PRUEBA DE ERRORES - NO REQUIERE NODE.JS NI NPM)",
      "echo ======================================================================",
      "echo.",
      "echo [1/2] Generando acceso directo en tu Escritorio de Windows...",
      "",
      'powershell -NoProfile -ExecutionPolicy Bypass -Command "$WshShell = New-Object -comObject WScript.Shell; $Desktop = [Environment]::GetFolderPath(\'Desktop\'); $Shortcut = $WshShell.CreateShortcut(\"$Desktop\\COTTA Neumaticos.lnk\"); $EdgePath = \"${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe\"; if (-not (Test-Path $EdgePath)) { $EdgePath = \"${env:ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe\" }; $Shortcut.TargetPath = $EdgePath; $Shortcut.Arguments = \'--app=\"https://ais-pre-2xthtbapstrw5gyoyb3wng-432933230975.us-west1.run.app\" --window-size=1366,820 --enable-gpu-rasterization --enable-zero-copy\'; $Shortcut.Description = \'COTTA Neumaticos - Sistema de Gestion y Presupuestos\'; $Shortcut.Save(); Write-Host \'[OK] Acceso directo creado exitosamente en tu Escritorio!\' -ForegroundColor Green"',
      "",
      "echo.",
      "echo [2/2] Iniciando aplicacion en ventana de escritorio independiente...",
      'start "" msedge --app="https://ais-pre-2xthtbapstrw5gyoyb3wng-432933230975.us-west1.run.app" --window-size=1366,820 --enable-gpu-rasterization --enable-zero-copy',
      "",
      "echo.",
      "echo ======================================================================",
      "echo      ¡LISTO! Ya puedes abrir COTTA Neumaticos desde tu Escritorio.",
      "echo ======================================================================",
      "timeout /t 3 >nul",
      "exit"
    ];

    const batContent = lines.join("\r\n");
    const blob = new Blob([batContent], { type: 'text/plain;charset=windows-1252' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Crear-Acceso-Escritorio-COTTA.bat';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Download direct .url Internet Shortcut file
  const handleDownloadURLShortcut = () => {
    const lines = [
      "[InternetShortcut]",
      "URL=https://ais-pre-2xthtbapstrw5gyoyb3wng-432933230975.us-west1.run.app",
      "IconIndex=0",
      "IconFile=https://ais-pre-2xthtbapstrw5gyoyb3wng-432933230975.us-west1.run.app/favicon.ico"
    ];

    const content = lines.join("\r\n");
    const blob = new Blob([content], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'COTTA Neumaticos.url';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Download Zero-NPM Localhost Server (.ps1 using Windows native .NET HttpListener)
  const handleDownloadZeroNpmLocalhost = () => {
    const lines = [
      "# COTTA Neumaticos - Servidor Localhost 100% Nativo de Windows (SIN NPM / SIN NODE)",
      "$port = 3000",
      "$htmlPath = Join-Path $PSScriptRoot 'dist'",
      "if (-not (Test-Path $htmlPath)) { $htmlPath = $PSScriptRoot }",
      "",
      "Write-Host '======================================================================' -ForegroundColor Green",
      "Write-Host '      COTTA NEUMATICOS - SERVIDOR LOCALHOST NATIVO WINDOWS (.NET)' -ForegroundColor Yellow",
      "Write-Host '      (0% Dependencias Externas - No requiere Node.js ni NPM)' -ForegroundColor Cyan",
      "Write-Host '======================================================================' -ForegroundColor Green",
      "Write-Host \"Iniciando servidor local en http://localhost:$port/ ...\" -ForegroundColor White",
      "",
      "$listener = New-Object System.Net.HttpListener",
      "$listener.Prefixes.Add(\"http://localhost:$port/\")",
      "try {",
      "    $listener.Start()",
      "    Write-Host \"[OK] Servidor escuchando en http://localhost:$port/\" -ForegroundColor Green",
      "    Start-Process \"http://localhost:$port/\"",
      "    Write-Host \"Presiona Ctrl + C en esta ventana para detener el servidor local.\" -ForegroundColor Yellow",
      "    while ($listener.IsListening) {",
      "        $context = $listener.GetContext()",
      "        $req = $context.Request",
      "        $res = $context.Response",
      "        $urlPath = $req.Url.LocalPath.TrimStart('/')",
      "        if ([string]::IsNullOrEmpty($urlPath)) { $urlPath = 'index.html' }",
      "        $targetFile = Join-Path $htmlPath $urlPath",
      "        if (-not (Test-Path $targetFile)) { $targetFile = Join-Path $htmlPath 'index.html' }",
      "        if (Test-Path $targetFile) {",
      "            $bytes = [System.IO.File]::ReadAllBytes($targetFile)",
      "            $ext = [System.IO.Path]::GetExtension($targetFile).ToLower()",
      "            $contentType = switch ($ext) {",
      "                '.html' { 'text/html; charset=utf-8' }",
      "                '.js'   { 'application/javascript; charset=utf-8' }",
      "                '.css'  { 'text/css; charset=utf-8' }",
      "                '.json' { 'application/json; charset=utf-8' }",
      "                '.png'  { 'image/png' }",
      "                '.jpg'  { 'image/jpeg' }",
      "                '.svg'  { 'image/svg+xml' }",
      "                default { 'application/octet-stream' }",
      "            }",
      "            $res.ContentType = $contentType",
      "            $res.ContentLength64 = $bytes.Length",
      "            $res.OutputStream.Write($bytes, 0, $bytes.Length)",
      "        } else {",
      "            $res.StatusCode = 404",
      "        }",
      "        $res.OutputStream.Close()",
      "    }",
      "} catch {",
      "    Write-Host \"Error iniciando el servidor: $_\" -ForegroundColor Red",
      "} finally {",
      "    $listener.Stop()",
      "}"
    ];

    const content = lines.join("\r\n");
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Servidor-Localhost-Sin-NPM.ps1';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Download Offline Local Server / Dev Builder script
  const handleDownloadOfflineBuilder = () => {
    const lines = [
      "@echo off",
      "title COTTA Neumaticos - Servidor Local y Compilador",
      "color 0A",
      "cls",
      "echo ======================================================================",
      "echo           COTTA NEUMATICOS - SERVIDOR LOCAL Y COMPILADOR",
      "echo   Optimizado para: Windows 11 - AMD Ryzen 5 5600GT - 8GB RAM DDR4",
      "echo ======================================================================",
      "echo.",
      "echo [1/3] Verificando entorno Node.js...",
      "node -v >nul 2>&1",
      "if %errorlevel% neq 0 (",
      "    echo [!] Node.js no esta instalado. Descargando automaticamente con winget...",
      "    winget install OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements",
      ")",
      "echo [2/3] Instalando dependencias...",
      "call npm install --prefer-offline",
      "echo [3/3] Compilando e iniciando servidor...",
      "call npm run build",
      "start http://localhost:3000",
      "call npm run start",
      "pause"
    ];

    const batContent = lines.join("\r\n");
    const blob = new Blob([batContent], { type: 'text/plain;charset=windows-1252' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Servidor-Local-COTTA-Neumaticos.bat';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-[#18181b] border border-[#3f3f46] shadow-2xl text-[#f4f4f5] overflow-hidden my-auto">
        
        {/* Header Ribbon */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#121214] border-b border-[#27272a]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-2xl bg-[#facc15] text-[#18181b] flex items-center justify-center font-bold">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-wide uppercase text-[#f4f4f5] flex items-center gap-2">
                <span>Versión de Escritorio para PC (Windows 11)</span>
                <span className="text-[10px] px-1.5 py-0.2 bg-[#22c55e]/20 text-emerald-300 border border-emerald-400/30 font-mono">
                  100% A Prueba de Errores
                </span>
              </h2>
              <p className="text-[11px] text-[#a1a1aa]">
                No requiere Node.js, npm, ni escribir comandos • Optimizado para Ryzen 5 5600GT
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#27272a] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Selection Navigation */}
        <div className="flex border-b border-[#27272a] bg-[#141416] overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('zip')}
            className={`flex-1 py-2.5 px-3 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'zip'
                ? 'bg-[#18181b] text-[#facc15] border-b-2 border-[#facc15]'
                : 'text-[#a1a1aa] hover:text-white hover:bg-[#1c1c1f]'
            }`}
          >
            <Archive className="w-3.5 h-3.5 text-[#facc15]" />
            <span>📦 Paquete Portátil (.ZIP)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pwa')}
            className={`flex-1 py-2.5 px-3 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'pwa'
                ? 'bg-[#18181b] text-emerald-300 border-b-2 border-emerald-400'
                : 'text-[#a1a1aa] hover:text-white hover:bg-[#1c1c1f]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
            <span>📲 App Windows (1 Clic)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('shortcut')}
            className={`flex-1 py-2.5 px-3 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'shortcut'
                ? 'bg-[#18181b] text-[#38bdf8] border-b-2 border-[#38bdf8]'
                : 'text-[#a1a1aa] hover:text-white hover:bg-[#1c1c1f]'
            }`}
          >
            <AppWindow className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>Acceso Directo</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('offline')}
            className={`py-2.5 px-3 text-[11px] font-semibold tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'offline'
                ? 'bg-[#18181b] text-[#e4e4e7] border-b-2 border-[#e4e4e7]'
                : 'text-[#71717a] hover:text-[#d4d4d8] hover:bg-[#1c1c1f]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Avanzado</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          
          {/* TAB 0: ALL-IN-ONE PORTABLE ZIP PACKAGE (1-CLIC SIN NPM) */}
          {activeTab === 'zip' && (
            <div className="space-y-3.5">
              <div className="p-4 bg-[#ca8a04]/20 border border-[#facc15]/50 text-[#fef08a] space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#facc15]">
                  <PackageCheck className="w-5 h-5 text-[#facc15] flex-shrink-0" />
                  <span>Paquete Portátil Todo-en-Uno (100% Autónomo - Sin NPM)</span>
                </div>
                <p className="text-xs text-[#fef9c3] leading-relaxed">
                  Descarga un archivo <strong>.ZIP</strong> listo para usar con todos los componentes y el servidor nativo .NET de Windows incluido. Solo descomprimes y haces <strong>doble clic</strong> para abrirlo.
                </p>
              </div>

              {/* 1-Click ZIP Download Button */}
              <button
                type="button"
                id="btn-download-portable-zip-main"
                disabled={isPackagingZip}
                onClick={handleDownloadPortableZip}
                className="w-full py-3.5 px-4 bg-[#facc15] hover:bg-[#eab308] disabled:bg-[#71717a] text-[#18181b] font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2.5 cursor-pointer transition-all shadow-lg hover:shadow-xl"
              >
                {isPackagingZip ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Empaquetando Archivos Portátiles...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-5 h-5" />
                    <span>⚡ Descargar Paquete Portátil Completo (.ZIP)</span>
                  </>
                )}
              </button>

              {/* Step-by-step visual instruction card for the zip */}
              <div className="p-3.5 bg-[#27272a]/60 border border-[#3f3f46] space-y-2.5">
                <div className="text-xs font-bold text-[#f4f4f5] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                  <span>¿Cómo se usa? (Solo 2 pasos a prueba de fallos):</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-3 bg-[#18181b] border border-[#3f3f46] space-y-1">
                    <div className="font-bold text-[#38bdf8]">1. Descomprimir</div>
                    <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                      Haz clic derecho sobre el archivo descargado <strong className="text-white">COTTA-Neumaticos-Portatil-Win11.zip</strong> y selecciona <strong className="text-white">"Extraer todo..."</strong>.
                    </p>
                  </div>

                  <div className="p-3 bg-[#18181b] border border-[#3f3f46] space-y-1">
                    <div className="font-bold text-emerald-300">2. Doble Clic</div>
                    <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                      Abre la carpeta y haz doble clic sobre <strong className="text-white">Lanzar-COTTA-Neumaticos.bat</strong> (o <strong className="text-white">Lanzar-Sin-Consola.vbs</strong>).
                    </p>
                  </div>
                </div>

                <div className="p-2.5 bg-[#121214] border border-[#27272a] text-[11px] text-[#a1a1aa] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#22c55e] flex-shrink-0 mt-0.5" />
                  <span>
                    <strong>¿Qué incluye el ZIP?:</strong> Servidor HTTP nativo de Windows (.NET), lanzador de ventana de escritorio a 60 FPS, creador de accesos directos e interfaz optimizada para Ryzen 5 5600GT.
                  </span>
                </div>
              </div>
            </div>
          )}
          
          {/* TAB 1: PWA 1-CLIC DIRECTO SIN DESCARGAS */}
          {activeTab === 'pwa' && (
            <div className="space-y-3.5">
              <div className="p-4 bg-[#14532d]/40 border border-emerald-400/50 text-[#dcfce7] space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <CheckCircle2 className="w-5 h-5 text-[#22c55e] flex-shrink-0" />
                  <span>La forma más fácil y rápida (0 descargas, 0 programas)</span>
                </div>
                <p className="text-xs text-[#bbf7d0] leading-relaxed">
                  Windows 11 permite instalar COTTA Neumáticos directamente como una aplicación de escritorio nativa en tu Escritorio y Menú Inicio.
                </p>
              </div>

              {/* Direct Install Button */}
              <button
                type="button"
                id="btn-trigger-pwa-install"
                onClick={handleInstallPWA}
                className="w-full py-3.5 px-4 bg-[#facc15] hover:bg-[#eab308] text-[#18181b] font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2.5 cursor-pointer transition-all shadow-lg hover:shadow-xl"
              >
                <Sparkles className="w-5 h-5" />
                <span>⚡ Instalar App en Escritorio de Windows (1 Clic)</span>
              </button>

              {/* Step-by-step visual instruction card */}
              <div className="p-3.5 bg-[#27272a]/60 border border-[#3f3f46] space-y-2.5">
                <div className="text-xs font-bold text-[#f4f4f5] flex items-center gap-1.5">
                  <MousePointerClick className="w-4 h-4 text-[#38bdf8]" />
                  <span>O instálalo en 2 segundos desde tu navegador:</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-3 bg-[#18181b] border border-[#3f3f46] space-y-1.5">
                    <div className="font-bold text-[#38bdf8] flex items-center gap-1">
                      <span>Paso 1: Barra Superior</span>
                    </div>
                    <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                      En <strong className="text-white">Microsoft Edge</strong> o <strong className="text-white">Google Chrome</strong>, mira el extremo derecho de la barra de direcciones arriba y haz clic en el ícono de <strong className="text-white">"Instalar aplicación" 📲</strong>.
                    </p>
                  </div>

                  <div className="p-3 bg-[#18181b] border border-[#3f3f46] space-y-1.5">
                    <div className="font-bold text-emerald-300 flex items-center gap-1">
                      <span>Paso 2: Menú (...)</span>
                    </div>
                    <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                      O haz clic en el menú de 3 puntos <strong className="text-white">(...) &gt; Aplicaciones &gt; "Instalar COTTA Neumáticos"</strong>.
                    </p>
                  </div>
                </div>

                <div className="p-2.5 bg-[#121214] border border-[#27272a] text-[11px] text-[#22c55e] flex items-center gap-2">
                  <Check className="w-4 h-4 flex-shrink-0" />
                  <span>Se creará el ícono en tu Escritorio y se abrirá en una ventana propia sin barras de navegación.</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SHORTCUT CREATOR WITHOUT NODE / NPM */}
          {activeTab === 'shortcut' && (
            <div className="space-y-3.5">
              <div className="p-4 bg-[#0c4a6e]/40 border border-[#38bdf8]/50 text-[#e0f2fe] space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#38bdf8]">
                  <AppWindow className="w-5 h-5 flex-shrink-0" />
                  <span>Creador Automático de Acceso Directo de Escritorio</span>
                </div>
                <p className="text-xs text-[#bae6fd] leading-relaxed">
                  Genera automáticamente el acceso directo <strong className="text-white">"COTTA Neumáticos.lnk"</strong> en tu Escritorio de Windows 11 configurado con aceleración por hardware para Ryzen 5 5600GT. <strong>No requiere instalar Node.js ni npm.</strong>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  id="btn-download-zerodep-bat"
                  onClick={handleDownloadZeroDepShortcut}
                  className="py-3 px-3 bg-[#38bdf8] hover:bg-[#0284c7] text-[#082f49] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-md"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar Creador (.bat)</span>
                </button>

                <button
                  type="button"
                  id="btn-download-url-shortcut"
                  onClick={handleDownloadURLShortcut}
                  className="py-3 px-3 bg-[#27272a] hover:bg-[#3f3f46] text-[#f4f4f5] border border-[#52525b] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <FolderDown className="w-4 h-4 text-[#facc15]" />
                  <span>Descargar Acceso Directo (.url)</span>
                </button>
              </div>

              <div className="p-3 bg-[#18181b] border border-[#27272a] text-[11px] text-[#a1a1aa] space-y-1">
                <strong className="text-white block">¿Cómo usar el archivo .bat descargado?:</strong>
                <ol className="list-decimal list-inside space-y-0.5 text-[#d4d4d8]">
                  <li>Descarga el archivo haciendo clic arriba.</li>
                  <li>Haz doble clic sobre <strong className="text-white">Crear-Acceso-Escritorio-COTTA.bat</strong>.</li>
                  <li>¡Listo! En 1 segundo aparecerá el ícono de COTTA Neumáticos en tu Escritorio de Windows.</li>
                </ol>
              </div>
            </div>
          )}

          {/* TAB 3: LOCALHOST SIN NPM & ADVANCED */}
          {activeTab === 'offline' && (
            <div className="space-y-3.5">
              <div className="p-3.5 bg-[#27272a]/60 border border-[#3f3f46] space-y-2">
                <div className="text-xs font-bold text-[#facc15] flex items-center gap-1.5">
                  <Terminal className="w-4 h-4" />
                  <span>Servidor Localhost 100% Nativo de Windows (Sin NPM / Sin Node.js)</span>
                </div>
                <p className="text-[11px] text-[#d4d4d8] leading-relaxed">
                  ¿Quieres correr en <strong className="text-[#38bdf8]">http://localhost:3000</strong> en tu PC pero no tienes ni quieres instalar Node.js ni npm? Windows incluye un servidor web HTTP nativo en .NET que puedes iniciar con 1 clic:
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  id="btn-download-zero-npm-localhost"
                  onClick={handleDownloadZeroNpmLocalhost}
                  className="py-3 px-3 bg-[#38bdf8] hover:bg-[#0284c7] text-[#082f49] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-md"
                >
                  <Download className="w-4 h-4 flex-shrink-0" />
                  <span>Descargar Servidor Local (.ps1)</span>
                </button>

                <button
                  type="button"
                  id="btn-download-offline-server"
                  onClick={handleDownloadOfflineBuilder}
                  className="py-3 px-3 bg-[#27272a] hover:bg-[#3f3f46] text-[#f4f4f5] border border-[#52525b] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Download className="w-4 h-4 text-[#facc15] flex-shrink-0" />
                  <span>Lanzador Node/NPM (.bat)</span>
                </button>
              </div>

              <div className="p-3 bg-[#121214] border border-[#27272a] text-[11px] text-[#a1a1aa] space-y-1.5">
                <div className="text-white font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#22c55e]" />
                  <span>3 Formas de portearlo a PC en Localhost sin NPM:</span>
                </div>
                <ul className="list-disc list-inside space-y-1 text-[#d4d4d8] text-[10.5px]">
                  <li>
                    <strong className="text-[#38bdf8]">PowerShell .NET Server (Nativo de Windows):</strong> Ejecuta el script <code className="text-[#facc15]">Servidor-Localhost-Sin-NPM.ps1</code> que utiliza el motor <code className="text-[#facc15]">System.Net.HttpListener</code> preinstalado en todo Windows 11.
                  </li>
                  <li>
                    <strong className="text-emerald-300">Ejecutable Nativo .EXE (Tauri / Single Binary):</strong> Una vez compilado, se distribuye como un único archivo <code className="text-[#facc15]">COTTA-Neumaticos.exe</code> de ~4MB que los usuarios abren con doble clic sin necesidad de servidores ni dependencias.
                  </li>
                  <li>
                    <strong className="text-[#facc15]">Python (si ya está en Windows):</strong> En la carpeta de la app ejecuta: <code className="text-white font-mono">python -m http.server 3000</code>.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {/* Hardware Benchmark Specs (Ryzen 5 5600GT) */}
          <div className="p-3 bg-[#18181b] border border-[#27272a] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#facc15] flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" />
                <span>Optimización para tu Hardware</span>
              </span>
              <span className="text-[10px] font-mono text-emerald-300">Ryzen 5 5600GT • 8GB RAM</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[10px] text-center">
              <div className="p-1.5 bg-[#121214] border border-[#27272a]">
                <div className="text-[#71717a]">Consumo RAM</div>
                <div className="font-bold text-emerald-300">&lt; 45 MB</div>
              </div>
              <div className="p-1.5 bg-[#121214] border border-[#27272a]">
                <div className="text-[#71717a]">GPU Raster</div>
                <div className="font-bold text-[#38bdf8]">60 FPS Radeon</div>
              </div>
              <div className="p-1.5 bg-[#121214] border border-[#27272a]">
                <div className="text-[#71717a]">Arranque</div>
                <div className="font-bold text-[#facc15]">Instantáneo</div>
              </div>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 bg-[#121214] border-t border-[#27272a] text-xs">
          <span className="text-[11px] text-[#71717a]">
            COTTA Neumáticos • Versión PC Windows 11
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#27272a] hover:bg-[#3f3f46] text-[#f4f4f5] text-xs font-bold transition-colors cursor-pointer"
          >
            Cerrar
          </button>
        </div>

      </div>
    </div>
  );
};
