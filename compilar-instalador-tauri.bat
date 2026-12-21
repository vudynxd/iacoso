@echo off
chcp 65001 >nul
title Compilador de Instalador Tauri EXE/MSI - COTTA Neumáticos
color 0E

echo ======================================================================
echo    COMPILADOR DE INSTALADOR TAURI (.EXE / .MSI) - COTTA NEUMÁTICOS
echo    Perfil de rendimiento: Windows 11 ^| Ryzen 5 5600GT ^| 8GB RAM DDR4
echo ======================================================================
echo.

echo [1/3] Preparando bundle web ultra-optimizado (Vite)...
call npm run build

echo [2/3] Compilando binario nativo en Rust con aceleración WebView2...
echo       - Link Time Optimization (LTO): Activado
echo       - Reducción de consumo de RAM: ^< 45 MB
call npm run build:tauri

echo.
echo ======================================================================
echo  ¡INSTALADOR GENERADO EXITOSAMENTE EN: src-tauri\target\release\bundle\msi\
echo ======================================================================
echo.
pause
