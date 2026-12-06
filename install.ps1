# Install the cockpit setup (layout, keys, themes and mods) into the Herdr app on Windows.
#
#   irm https://raw.githubusercontent.com/jeffarese/herdr-cockpit/main/install.ps1 | iex
#
#   .\install.ps1            install, or update everything to the latest
#   .\install.ps1 -Restore   undo it (every install, back to how Herdr was before)
#
# From the one-liner, undo with:
#   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/jeffarese/herdr-cockpit/main/install.ps1))) -Restore
#
# Mods whose `platforms` in mods.json leave Windows out (Spotify, remote open, the Chrome pane)
# are skipped, and the layout and keys come from config/windows. Everything this replaces is kept
# first in ~/.config/herdr-cockpit-backups/<time>/, in the same form install.sh uses.
# The app's home is ~/.config/herdr-app, or $env:HERDR_APP_HOME.
param([switch]$Restore)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }
$Layout = 'cockpit'
$AppHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $HOME '.config\herdr-app' }
$Backups = if ($env:HERDR_COCKPIT_BACKUPS) { $env:HERDR_COCKPIT_BACKUPS } else { Join-Path $HOME '.config\herdr-cockpit-backups' }
$Tarball = if ($env:HERDR_COCKPIT_TARBALL) { $env:HERDR_COCKPIT_TARBALL } else { 'https://github.com/jeffarese/herdr-cockpit/archive/refs/heads/main.tar.gz' }

function Say($msg) { Write-Host $msg }

function Write-Text($path, $text) {
    [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding $false))
}

# A GitHub branch, unpacked into a new folder under $into; returns that folder.
function Get-Repo($repo, $branch, $into) {
    $archive = Join-Path $into 'src.tar.gz'
    & curl.exe -fsSL -o $archive "https://github.com/$repo/archive/refs/heads/$branch.tar.gz"
    if ($LASTEXITCODE -ne 0) { throw "Couldn't download $repo ($branch)." }
    & tar.exe -xzf $archive -C $into
    if ($LASTEXITCODE -ne 0) { throw "Couldn't unpack $repo." }
    Remove-Item $archive
    @(Get-ChildItem $into -Directory)[0].FullName
}

# Records what the install replaced (copied here first) and what it created.
$script:Run = Join-Path $Backups (Get-Date -Format 'yyyyMMdd-HHmmss')
$script:Log = [ordered]@{ replaced = @(); created = @(); tools = @() }

function Save-Before($path) {
    $rel = $path.Substring($AppHome.TrimEnd('\').Length + 1)
    $relPosix = $rel.Replace('\', '/')
    if (-not (Test-Path -LiteralPath $path)) { $script:Log.created += $relPosix; return }
    $dest = Join-Path $script:Run $rel
    New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
    Copy-Item -LiteralPath $path $dest -Recurse -Force
    $script:Log.replaced += $relPosix
}

function Put-File($src, $dest) {
    if ((Test-Path -LiteralPath $dest) -and ((Get-FileHash $src).Hash -eq (Get-FileHash $dest).Hash)) { return }
    Save-Before $dest
    New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
    Copy-Item -LiteralPath $src $dest -Force
}

function Install-Mod($mod, $tmp) {
    $branch = if ($mod.branch) { $mod.branch } else { 'main' }
    $into = Join-Path $tmp $mod.name
    New-Item -ItemType Directory -Force $into | Out-Null
    $src = Join-Path (Get-Repo $mod.repo $branch $into) "mods\$($mod.name)"
    if (-not (Test-Path (Join-Path $src 'mod.json'))) { throw "$($mod.repo) has no mods/$($mod.name)/mod.json on $branch." }
    $dest = Join-Path $AppHome "mods\$($mod.name)"
    Save-Before $dest
    if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
    Copy-Item -LiteralPath $src $dest -Recurse
    Say ("  + {0,-14} {1}" -f $mod.name, $mod.what)
}

# The cockpit's keys over yours: yours stay unless a cockpit key uses the same shortcut.
function Merge-Keys($ours) {
    $path = Join-Path $AppHome 'keys.json'
    $theirs = New-Object PSObject
    if (Test-Path $path) {
        try { $theirs = Get-Content $path -Raw -Encoding UTF8 | ConvertFrom-Json }
        catch { Say "  ! keys.json isn't valid JSON right now; left it alone."; return }
    }
    $before = $theirs | ConvertTo-Json -Depth 10
    foreach ($section in $ours.PSObject.Properties) {
        if (-not $theirs.PSObject.Properties[$section.Name]) {
            $theirs | Add-Member -NotePropertyName $section.Name -NotePropertyValue (New-Object PSObject)
        }
        $target = $theirs.($section.Name)
        foreach ($b in $section.Value.PSObject.Properties) {
            if ($target.PSObject.Properties[$b.Name]) { $target.($b.Name) = $b.Value }
            else { $target | Add-Member -NotePropertyName $b.Name -NotePropertyValue $b.Value }
        }
    }
    $after = $theirs | ConvertTo-Json -Depth 10
    if ($after -ne $before) {
        Save-Before $path
        Write-Text $path ($after + "`n")
    }
    Say '  + keys merged into keys.json (yours kept unless a cockpit key uses the same shortcut)'
}

function Test-Windows($entry) {
    -not $entry.platforms -or (@($entry.platforms) -contains 'windows')
}

function Install-Cockpit {
    if (-not (Test-Path (Join-Path $AppHome 'mods'))) { throw "No Herdr app home at $AppHome. Open the Herdr app once first." }
    foreach ($exe in 'curl.exe', 'tar.exe') {
        if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { throw "The installer needs $exe (Windows 10 1803 or newer has it)." }
    }
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('herdr-cockpit-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory $tmp | Out-Null
    try {
        $root = if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot 'mods.json'))) { $PSScriptRoot } else {
            $into = Join-Path $tmp 'cockpit'
            New-Item -ItemType Directory $into | Out-Null
            & curl.exe -fsSL -o (Join-Path $into 'src.tar.gz') $Tarball
            if ($LASTEXITCODE -ne 0) { throw "Couldn't fetch the setup from $Tarball" }
            & tar.exe -xzf (Join-Path $into 'src.tar.gz') -C $into --strip-components 1
            if (-not (Test-Path (Join-Path $into 'mods.json'))) { throw "Couldn't fetch the setup from $Tarball" }
            $into
        }
        $manifest = Get-Content (Join-Path $root 'mods.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        try {
            Say 'Mods:'
            foreach ($mod in $manifest.mods) {
                if (Test-Windows $mod) { Install-Mod $mod $tmp }
                else { Say ("  - {0,-14} skipped: {1} only" -f $mod.name, (@($mod.platforms) -join ', ')) }
            }
            foreach ($tool in @($manifest.tools)) {
                if ($tool -and -not (Test-Windows $tool)) { Say ("  - {0,-14} skipped: not on Windows yet" -f $tool.name) }
            }
            Say 'Layout, themes and keys:'
            foreach ($src in Get-ChildItem (Join-Path $root 'config\windows\layouts') -File) {
                Put-File $src.FullName (Join-Path $AppHome "layouts\$($src.Name)")
            }
            $preview = Join-Path $root "config\layouts\$Layout.svg"
            if (Test-Path $preview) { Put-File $preview (Join-Path $AppHome "layouts\$Layout.svg") }
            $themes = @(Get-ChildItem (Join-Path $root 'config\themes') -Filter *.json -File)
            foreach ($src in $themes) { Put-File $src.FullName (Join-Path $AppHome "themes\$($src.Name)") }
            Say "  + layout '$Layout' and $($themes.Count) themes"
            Merge-Keys (Get-Content (Join-Path $root 'config\windows\keys.json') -Raw -Encoding UTF8 | ConvertFrom-Json)
        } finally {
            New-Item -ItemType Directory -Force $script:Run | Out-Null
            Write-Text (Join-Path $script:Run 'manifest.json') (($script:Log | ConvertTo-Json -Depth 3) + "`n")
        }
    } finally {
        Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }

    $app = Get-Command herdr-app.exe -ErrorAction SilentlyContinue
    $running = $false
    if ($app -and -not $env:HERDR_APP_HOME) {
        & $app.Source status *> $null
        $running = $LASTEXITCODE -eq 0
    }
    if ($running) {
        Start-Sleep 1  # Herdr watches layouts asynchronously; let its catalog see the new file.
        & $app.Source do layout.switch --name $Layout *> $null
        Say "`nDone. Herdr is now on the '$Layout' layout (Ctrl+Shift+L switches layouts)."
    } else {
        Say "`nDone. Open Herdr and pick '$Layout' with Ctrl+Shift+L."
    }
    Say "Anything replaced is in $script:Run; undo with: install.ps1 -Restore"
}

function Undo-Run($run) {
    $log = Get-Content (Join-Path $run 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($rel in @($log.created)) {
        if (-not $rel) { continue }
        $path = Join-Path $AppHome $rel.Replace('/', '\')
        if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force }
    }
    foreach ($rel in @($log.replaced)) {
        if (-not $rel) { continue }
        $win = $rel.Replace('/', '\')
        $src = Join-Path $run $win
        $dest = Join-Path $AppHome $win
        if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
        New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
        Copy-Item -LiteralPath $src $dest -Recurse -Force
    }
    Rename-Item $run ((Split-Path $run -Leaf) + '.restored')
}

function Restore-Cockpit {
    $runs = @()
    if (Test-Path $Backups) {
        $runs = @(Get-ChildItem $Backups -Directory | Where-Object { $_.Name -notlike '*.restored' -and (Test-Path (Join-Path $_.FullName 'manifest.json')) } | Sort-Object Name)
    }
    if ($runs.Count -eq 0) { throw "Nothing to restore in $Backups." }
    [array]::Reverse($runs)
    foreach ($run in $runs) { Undo-Run $run.FullName }
    $s = if ($runs.Count -gt 1) { 's' } else { '' }
    Say "Undid $($runs.Count) install$s`: Herdr is back to how it was before $($runs[-1].Name)."
}

if ($Restore) { Restore-Cockpit } else { Install-Cockpit }
