# FMEA Risk Manager - installateur Windows (sans dependance)
# v4.3 : lancement en arriere-plan, aucune fenetre Node dans la barre des taches
$ErrorActionPreference = 'Stop'
$src = Join-Path (Split-Path $PSScriptRoot -Parent) 'app'
$dest = Join-Path $env:LOCALAPPDATA 'FMEA-Risk-Manager'

Write-Host "Installation de FMEA Risk Manager dans $dest ..."
New-Item -ItemType Directory -Force -Path $dest | Out-Null
# Arret d'une ancienne instance (ex. fenetre Node minimisee des versions precedentes)
try {
  $old = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*$dest*server.js*" }
  foreach ($o in $old) {
    Stop-Process -Id $o.ProcessId -Force -ErrorAction SilentlyContinue
    Write-Host "Ancienne instance arretee (fenetre Node fermee)."
  }
} catch {}

foreach ($f in @('server.js','index.html')) {
  Copy-Item (Join-Path $src $f) (Join-Path $dest $f) -Force
}
# Ne jamais ecraser les donnees existantes
$dataDir = Join-Path $dest 'data'
if (-not (Test-Path $dataDir)) { New-Item -ItemType Directory -Force -Path $dataDir | Out-Null }

# Verification Node.js
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host "Node.js introuvable. Installez Node.js LTS depuis https://nodejs.org puis relancez cet installateur." -ForegroundColor Yellow
} else {
  Write-Host ("Node.js detecte : " + (& node --version))
}

# Regle pare-feu (reseau prive, port 4410) - necessite parfois les droits admin
try {
  if (-not (Get-NetFirewallRule -DisplayName 'FMEA Risk Manager 4410' -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName 'FMEA Risk Manager 4410' -Direction Inbound -Protocol TCP `
      -LocalPort 4410 -Action Allow -Profile Private | Out-Null
    Write-Host "Regle pare-feu ajoutee (port 4410, reseau prive)."
  }
} catch { Write-Host "Pare-feu : regle non ajoutee (droits insuffisants). L'application reste accessible en local." -ForegroundColor Yellow }

# Lanceurs caches : aucune fenetre Node dans la barre des taches
Set-Content -Path (Join-Path $dest 'demarrer.ps1') -Encoding UTF8 -Value @'
param([switch]$SansNavigateur)
# FMEA Risk Manager - demarrage du serveur SANS fenetre console (arriere-plan)
$ErrorActionPreference = 'SilentlyContinue'
$dest = $PSScriptRoot
$port = 4410
$url = "http://localhost:$port/"
function Test-Port {
  try {
    $c = New-Object Net.Sockets.TcpClient
    $r = $c.BeginConnect('127.0.0.1', $port, $null, $null)
    $ok = $r.AsyncWaitHandle.WaitOne(300)
    if ($ok) { $c.EndConnect($r) }
    $c.Close()
    return $ok
  } catch { return $false }
}
if (-not (Test-Port)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show("Node.js introuvable. Installez Node.js LTS depuis https://nodejs.org puis relancez le raccourci.", "FMEA Risk Manager")
    exit 1
  }
  $p = Start-Process -FilePath $node -ArgumentList ('"' + (Join-Path $dest 'server.js') + '"') `
    -WorkingDirectory $dest -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $dest 'serveur.log') `
    -RedirectStandardError (Join-Path $dest 'serveur-erreurs.log')
  Set-Content -Path (Join-Path $dest 'serveur.pid') -Value $p.Id -Encoding ASCII
  for ($i = 0; $i -lt 50 -and -not (Test-Port); $i++) { Start-Sleep -Milliseconds 200 }
}
if (-not $SansNavigateur) { Start-Process $url }
'@
Set-Content -Path (Join-Path $dest 'arreter.ps1') -Encoding UTF8 -Value @'
# FMEA Risk Manager - arret propre du serveur en arriere-plan
$ErrorActionPreference = 'SilentlyContinue'
$dest = $PSScriptRoot
$port = 4410
$arrete = $false
$pidFile = Join-Path $dest 'serveur.pid'
if (Test-Path $pidFile) {
  $srvPid = [int](Get-Content $pidFile -Raw)
  $proc = Get-Process -Id $srvPid -ErrorAction SilentlyContinue
  if ($proc -and $proc.ProcessName -eq 'node') {
    Stop-Process -Id $srvPid -Force
    $arrete = $true
  }
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}
if (-not $arrete) {
  # Repli : processus Node qui ecoute sur le port de l'application
  $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) {
    $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'node') {
      Stop-Process -Id $conn.OwningProcess -Force
      $arrete = $true
    }
  }
}
Add-Type -AssemblyName System.Windows.Forms
if ($arrete) {
  [void][System.Windows.Forms.MessageBox]::Show("Le serveur FMEA Risk Manager est arrete.", "FMEA Risk Manager")
} else {
  [void][System.Windows.Forms.MessageBox]::Show("Le serveur FMEA Risk Manager ne tournait pas (rien a arreter).", "FMEA Risk Manager")
}
'@
Set-Content -Path (Join-Path $dest 'demarrer.vbs') -Encoding ASCII -Value @'
Dim sh, fso, dir
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dir & "\demarrer.ps1""", 0, False
'@
Set-Content -Path (Join-Path $dest 'demarrer-silencieux.vbs') -Encoding ASCII -Value @'
Dim sh, fso, dir
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dir & "\demarrer.ps1"" -SansNavigateur", 0, False
'@
Set-Content -Path (Join-Path $dest 'arreter.vbs') -Encoding ASCII -Value @'
Dim sh, fso, dir
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dir & "\arreter.ps1""", 0, False
'@

# Raccourcis Bureau + menu Demarrer (via wscript : aucune fenetre console)
$w = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$links = @(
  @{ Path = (Join-Path $desktop 'FMEA Risk Manager.lnk');           Target = 'wscript.exe'; Args = '"' + $dest + '\demarrer.vbs"'; Desc = 'FMEA Risk Manager - demarrer le serveur (arriere-plan) et ouvrir le navigateur' },
  @{ Path = (Join-Path $startMenu 'FMEA Risk Manager.lnk');         Target = 'wscript.exe'; Args = '"' + $dest + '\demarrer.vbs"'; Desc = 'FMEA Risk Manager - demarrer le serveur (arriere-plan) et ouvrir le navigateur' },
  @{ Path = (Join-Path $desktop 'FMEA Risk Manager - Arreter.lnk'); Target = 'wscript.exe'; Args = '"' + $dest + '\arreter.vbs"';  Desc = 'Arreter le serveur FMEA Risk Manager' },
  @{ Path = (Join-Path $startMenu 'FMEA Risk Manager - Arreter.lnk'); Target = 'wscript.exe'; Args = '"' + $dest + '\arreter.vbs"'; Desc = 'Arreter le serveur FMEA Risk Manager' }
)
foreach ($l in $links) {
  try {
    $s = $w.CreateShortcut($l.Path)
    $s.TargetPath = $l.Target
    $s.Arguments = $l.Args
    $s.WorkingDirectory = $dest
    $s.Description = $l.Desc
    $s.Save()
  } catch {}
}

# Demarrage automatique avec Windows (optionnel, sans ouvrir le navigateur)
$startupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'FMEA Risk Manager.lnk'
$rep = Read-Host "Demarrer FMEA Risk Manager automatiquement avec Windows, en arriere-plan et sans ouvrir le navigateur ? (O/N)"
if ($rep -match '^[oOyY]') {
  try {
    $s = $w.CreateShortcut($startupLnk)
    $s.TargetPath = 'wscript.exe'
    $s.Arguments = '"' + $dest + '\demarrer-silencieux.vbs"'
    $s.WorkingDirectory = $dest
    $s.Description = 'FMEA Risk Manager - demarrage automatique (arriere-plan)'
    $s.Save()
    Write-Host "Demarrage automatique active. Pour le retirer : relancez cet installateur et repondez N, ou supprimez le raccourci dans le dossier Demarrage (Win+R puis shell:startup)."
  } catch {}
} else {
  if (Test-Path $startupLnk) { Remove-Item $startupLnk -Force; Write-Host "Demarrage automatique retire." }
}

Write-Host ""
Write-Host "Installation terminee." -ForegroundColor Green
Write-Host "Lancez le raccourci 'FMEA Risk Manager' (Bureau) : le serveur demarre en arriere-plan,"
Write-Host "sans aucune fenetre Node, et le navigateur s'ouvre sur http://localhost:4410/"
Write-Host "Pour arreter le serveur : raccourci 'FMEA Risk Manager - Arreter' (Bureau)."
Write-Host "  Utilisateur : admin    Mot de passe : admin123  (a changer des la premiere connexion)"
Write-Host "Depuis un autre poste du reseau local : http://ADRESSE-IP-DU-PC:4410/"
