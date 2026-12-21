@echo off
chcp 65001 >nul
title Compilador APK Android (Kotlin + Android SDK) - COTTA Neumáticos
color 0A

echo ======================================================================
echo       COMPILADOR APK ANDROID NATIVO (KOTLIN) - COTTA NEUMÁTICOS
echo ======================================================================
echo.

cd /d "%~dp0android"
if exist gradlew.bat (
  call gradlew.bat assembleDebug assembleRelease
) else (
  gradle assembleDebug assembleRelease
)

if %errorlevel% neq 0 (
  echo.
  echo [ERROR] Revisa que tengas instalado JDK 17 y Android SDK (ANDROID_HOME).
  pause
  exit /b 1
)

if exist "app\build\outputs\apk\release\app-release.apk" (
  copy /Y "app\build\outputs\apk\release\app-release.apk" "..\public\cotta-neumaticos.apk" >nul
  echo [OK] APK copiado a public\cotta-neumaticos.apk para descarga directa desde el celular.
) else if exist "app\build\outputs\apk\debug\app-debug.apk" (
  copy /Y "app\build\outputs\apk\debug\app-debug.apk" "..\public\cotta-neumaticos.apk" >nul
  echo [OK] APK Debug copiado a public\cotta-neumaticos.apk para descarga directa desde el celular.
)

echo.
pause
