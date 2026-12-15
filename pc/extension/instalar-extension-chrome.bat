@echo off
rem Volumen+ PC - ayuda para instalar el modo extension en Chrome (una sola vez).
echo.
echo  VOLUMEN+ PC - instalar la extension en Google Chrome
echo  ----------------------------------------------------
echo  1. En la ventana de Chrome que se abre, activa "Modo de desarrollador" (arriba a la derecha).
echo  2. Toca "Cargar descomprimida" y elige esta carpeta:
echo        %~dp0
echo  3. Fija el icono de Volumen+ PC con el alfiler (pieza de rompecabezas).
echo  Atajo: Alt + Shift + V prende o apaga el turbo en la pestana.
echo.
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
start "" "%CHROME%" chrome://extensions
pause
