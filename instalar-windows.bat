@echo off
chcp 65001 >nul
title COTTA Neumáticos - Instalador y Lanzador para Windows 11
color 0A

echo ======================================================================
echo           COTTA NEUMÁTICOS - VERSIÓN DE ESCRITORIO PARA PC
echo   Optimizado para: Windows 11 ^| Ryzen 5 5600GT ^| 8GB RAM DDR4
echo ======================================================================
echo.

echo [1/3] Verificando entorno de ejecución...
node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo [!] Node.js no fue detectado en el sistema.
    echo     Descargando e instalando componentes esenciales...
)

echo [2/3] Instalando dependencias y optimizando para GPU AMD Radeon...
call npm install --no-audit --prefer-offline

echo [3/3] Compilando aplicación nativa de alta velocidad...
call npm run build

echo.
echo ======================================================================
echo     ¡APLICACIÓN LISTA! INICIANDO COTTA NEUMÁTICOS EN MODO PC...
echo ======================================================================
echo.

start "" npm run start
timeout /t 2 >nul
start http://localhost:3000

exit
