# BACKUP COMPLETO DO SISTEMA BIOCELL — procedimento oficial (não muda)
# Rodar no Windows com dois cliques em E:\backup-biocell.bat
#
# O que faz, sempre igual:
#   1. Mantém em E:\biocell-sistema uma cópia do código de produção (branch main). Essa pasta é só para backup: não editar.
#   2. Salva em E:\backups\biocell-<data-hora>\
#        codigo\biocell.bundle   histórico completo do Git, todas as branches (restaura com: git clone biocell.bundle)
#        banco\tabelas\*.json    todas as tabelas do banco
#        banco\anexos\...        exames, termos das OS, fotos de pacientes, documentos das unidades
#        banco\resumo.json       contagem de registros e anexos
#   O banco só é lido; nada é alterado.
$ErrorActionPreference = "Stop"
$sistema = "E:\biocell-sistema"
$envOrigem = "E:\biocell-orcamentos\.env"
$pasta = "E:\backups\biocell-" + (Get-Date -Format "yyyy-MM-dd_HH-mm")

# 1. Código de produção atualizado
if (Test-Path "$sistema\.git") {
    git -C $sistema fetch --all --prune
    git -C $sistema checkout -q main
    git -C $sistema reset -q --hard origin/main
} else {
    git clone https://github.com/vetjivago/biocell.git $sistema
}
if (-not (Test-Path "$sistema\.env")) { Copy-Item $envOrigem "$sistema\.env" }

# 2. Código: histórico completo
New-Item -ItemType Directory -Force "$pasta\codigo" | Out-Null
git -C $sistema bundle create "$pasta\codigo\biocell.bundle" --all

# 3. Banco: tabelas e anexos
Set-Location $sistema
$lock = (Get-FileHash package-lock.json).Hash
if (-not (Test-Path node_modules) -or -not (Test-Path .lock-instalado) -or (Get-Content .lock-instalado) -ne $lock) {
    npm ci
    Set-Content .lock-instalado $lock
}
npx prisma generate
$env:BACKUP_DIR = "$pasta\banco"
npx tsx prisma/backup.ts

Write-Host ""
Write-Host "Backup completo salvo em $pasta"
