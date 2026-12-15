@echo off
rem Abre Volumen+ PC (lo mismo que el acceso directo del Escritorio).
start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0iniciar-volumen.ps1"
