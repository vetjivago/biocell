@echo off
rem Copie este arquivo para E:\backup-biocell.bat. Ele sempre roda a versão mais recente do procedimento.
if not exist "E:\biocell-sistema\.git" git clone https://github.com/vetjivago/biocell.git "E:\biocell-sistema"
git -C "E:\biocell-sistema" fetch -q origin main
git -C "E:\biocell-sistema" show origin/main:scripts/backup-completo.ps1 > "%TEMP%\backup-completo.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "%TEMP%\backup-completo.ps1"
pause
