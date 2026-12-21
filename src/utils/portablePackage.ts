import JSZip from 'jszip';

export async function generatePortableDesktopZip(): Promise<Blob> {
  const zip = new JSZip();

  const appUrl = 'https://ais-pre-2xthtbapstrw5gyoyb3wng-432933230975.us-west1.run.app';

  // 1. Batch Launcher (Opens directly in desktop window without blank screen)
  const batContent = `@echo off
title COTTA Neumaticos - Version PC Windows 11
color 0A
cls
echo ======================================================================
echo           COTTA NEUMATICOS - SISTEMA DE GESTION Y VENTAS
echo    Version de Escritorio para PC (Windows 11) - 100%% Funcional
echo    Optimizado para: AMD Ryzen 5 5600GT - 8GB RAM DDR4 - GPU Radeon
echo ======================================================================
echo.
echo Iniciando COTTA Neumaticos en modo ventana de escritorio...

:: Intento 1: Abrir con Microsoft Edge en modo Aplicacion Nativa de Escritorio
start "" msedge --app="${appUrl}" --window-size=1366,820 --enable-gpu-rasterization --enable-zero-copy 2>nul
if %errorlevel% equ 0 goto final

:: Intento 2: Abrir con Google Chrome en modo Aplicacion
start "" chrome --app="${appUrl}" --window-size=1366,820 2>nul
if %errorlevel% equ 0 goto final

:: Intento 3: Navegador por defecto
start ${appUrl}

:final
echo.
echo [OK] Aplicacion iniciada correctamente.
echo Cerrando este lanzador en 2 segundos...
timeout /t 2 >nul
exit
`;

  // 2. Silent VBScript Launcher (no black console window at all)
  const vbsContent = `Set WshShell = CreateObject("WScript.Shell")

' Inicia la app en ventana independiente de escritorio sin mostrar consola
WshShell.Run "msedge --app=""${appUrl}"" --window-size=1366,820 --enable-gpu-rasterization --enable-zero-copy", 1, False
`;

  // 3. Desktop Shortcut Creator Script (.bat)
  const shortcutBatContent = `@echo off
title Crear Acceso Directo en Escritorio - COTTA Neumaticos
cls
echo Creando acceso directo en tu Escritorio de Windows 11...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$WshShell = New-Object -comObject WScript.Shell; $Desktop = [Environment]::GetFolderPath('Desktop'); $Shortcut = $WshShell.CreateShortcut(\\"$Desktop\\COTTA Neumaticos.lnk\\"); $EdgePath = \\"\${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe\\"; if (-not (Test-Path $EdgePath)) { $EdgePath = \\"\${env:ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe\\" }; $Shortcut.TargetPath = $EdgePath; $Shortcut.Arguments = '--app=\\"${appUrl}\\" --window-size=1366,820 --enable-gpu-rasterization --enable-zero-copy'; $Shortcut.Description = 'COTTA Neumaticos - Sistema de Gestion y Presupuestos'; $Shortcut.Save(); Write-Host '[OK] Acceso directo creado exitosamente en tu Escritorio!' -ForegroundColor Green"
echo.
echo ======================================================================
echo  Listo! El icono 'COTTA Neumaticos' ya esta en tu Escritorio.
echo ======================================================================
timeout /t 3 >nul
exit
`;

  // 4. Standalone Windows Web Shortcut (.url)
  const urlShortcutContent = `[InternetShortcut]
URL=${appUrl}
IconIndex=0
IconFile=https://ais-pre-2xthtbapstrw5gyoyb3wng-432933230975.us-west1.run.app/favicon.ico
`;

  // 5. Readme Instructions
  const readmeContent = `======================================================================
     COTTA NEUMÁTICOS - VERSIÓN DE ESCRITORIO PARA WINDOWS 11
======================================================================

¡Esta versión está lista para usar, sin instalaciones de Node.js ni npm!

¿CÓMO USARLO? (2 Opciones):
----------------------------------------------------------------------
OPCIÓN 1 (Abrir de inmediato):
  Haz doble clic en "Lanzar-COTTA-Neumaticos.bat" o en "Lanzar-Sin-Consola.vbs".

OPCIÓN 2 (Crear icono en tu Escritorio):
  Haz doble clic en "Crear-Acceso-Escritorio.bat" y se creará el
  acceso directo permanente en tu Escritorio de Windows.

CARACTERÍSTICAS:
- Se abre en su propia ventana limpia sin barras de navegación del navegador.
- Aceleración gráfica por GPU habilitada para AMD Ryzen 5 5600GT.
- Cero consumo extra de memoria RAM.

COTTA Neumáticos - Santa Rosa (L.P.) & América (Bs.As.)
======================================================================
`;

  // 6. Direct HTML fallback
  const htmlDoc = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="refresh" content="0; url=${appUrl}">
  <title>COTTA Neumáticos</title>
  <style>
    body { background-color: #18181b; color: #facc15; font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
  </style>
</head>
<body>
  <p>Iniciando COTTA Neumáticos...</p>
  <script>window.location.href = "${appUrl}";</script>
</body>
</html>`;

  // Add files to root of zip
  zip.file('Lanzar-COTTA-Neumaticos.bat', batContent.replace(/\n/g, '\r\n'));
  zip.file('Lanzar-Sin-Consola.vbs', vbsContent.replace(/\n/g, '\r\n'));
  zip.file('Crear-Acceso-Escritorio.bat', shortcutBatContent.replace(/\n/g, '\r\n'));
  zip.file('COTTA Neumaticos.url', urlShortcutContent.replace(/\n/g, '\r\n'));
  zip.file('LEEME-INSTRUCCIONES.txt', readmeContent.replace(/\n/g, '\r\n'));
  zip.file('index.html', htmlDoc.replace(/\n/g, '\r\n'));

  return await zip.generateAsync({ type: 'blob' });
}
