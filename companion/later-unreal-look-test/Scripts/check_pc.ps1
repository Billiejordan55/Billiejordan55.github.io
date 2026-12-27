# Reports whether this PC can run the look test. Changes nothing.
$ErrorActionPreference = 'Stop'

$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($smi) { "Graphics card: " + (& $smi.Source --query-gpu=name,memory.total,memory.used,driver_version --format=csv,noheader) }
else { "Graphics card: " + ((Get-CimInstance Win32_VideoController).Name -join ', ') + " (nvidia-smi not found)" }

$os = Get-CimInstance Win32_OperatingSystem
"Processor: " + (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
"Memory: {0:N0} GB" -f ((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
"Windows: $($os.Caption), build $($os.BuildNumber)"
Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { "Drive {0} {1:N0} GB free of {2:N0} GB" -f $_.DeviceID, ($_.FreeSpace / 1GB), ($_.Size / 1GB) }

$list = Join-Path $env:ProgramData 'Epic\UnrealEngineLauncher\LauncherInstalled.dat'
$engine = if (Test-Path $list) { (Get-Content $list -Raw | ConvertFrom-Json).InstallationList | Where-Object AppName -eq 'UE_5.8' | Select-Object -First 1 }
if (-not $engine) { "Unreal 5.8: not installed yet"; return }
"Unreal 5.8: $($engine.InstallLocation)"
$content = Join-Path $engine.InstallLocation 'Engine\Plugins\MetaHuman\MetaHumanCharacter\Content'
# Core Data adds the presets and wardrobe. The folder name may differ, so the size is shown too.
$size = if (Test-Path $content) { (Get-ChildItem $content -Recurse -File | Measure-Object Length -Sum).Sum / 1GB } else { 0 }
"MetaHuman content: {0:N1} GB, optional content folder present: {1}" -f $size, (Test-Path (Join-Path $content 'Optional'))
