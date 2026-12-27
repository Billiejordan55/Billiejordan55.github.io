# Runs each test level at 1080p with hair cards and with hair strands, and records speed, graphics memory and a picture.
#   powershell -ExecutionPolicy Bypass -File Scripts\measure.ps1 -Engine "C:\Program Files\Epic Games\UE_5.8"
# Close the Unreal editor first, because it uses graphics memory too. Results go to Saved\LookTest.
param(
    [Parameter(Mandatory)][string]$Engine,
    [string[]]$Levels = @('Mira_Close', 'Mira_Portrait', 'Mira_Full'),
    [int]$Frames = 3000,
    [int]$TimeoutSeconds = 900
)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '..\CompanionLookTest.uproject')).Path
$root = Split-Path $project
$exe = Join-Path $Engine 'Engine\Binaries\Win64\UnrealEditor.exe'
if (-not (Test-Path $exe)) { throw "Unreal wasn't found at $exe" }
if (Get-Process UnrealEditor -ErrorAction SilentlyContinue) { throw 'Close the Unreal editor first.' }
$out = Join-Path $root 'Saved\LookTest'
New-Item -ItemType Directory -Force $out | Out-Null

function Get-UsedVideoMemory { [int](& nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits | Select-Object -First 1) }

# Runs the game until $Done says so, then closes it. Returns the highest graphics memory seen, in MB, for the whole PC.
function Invoke-Game([string[]]$Arguments, [scriptblock]$Done) {
    $game = Start-Process $exe -ArgumentList (@("`"$project`"") + $Arguments) -PassThru
    $peak = 0
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    try {
        while (-not $game.HasExited -and -not (& $Done)) {
            if ((Get-Date) -gt $deadline) { throw "No result after $TimeoutSeconds seconds. See Saved\Logs." }
            $peak = [math]::Max($peak, (Get-UsedVideoMemory))
            Start-Sleep -Milliseconds 500
        }
    } finally {
        if (-not $game.HasExited) { Stop-Process -Id $game.Id; $game.WaitForExit() }
    }
    $peak
}

$results = foreach ($level in $Levels) {
    foreach ($hair in 'cards', 'strands') {
        $strands = [int]($hair -eq 'strands')
        $common = @("/Game/LookTest/$level", '-game', '-windowed', '-ResX=1920', '-ResY=1080', '-ForceRes', '-nosplash', '-nosound', "-dpcvars=r.HairStrands.Strands=$strands,r.VSync=0,t.MaxFPS=0,r.ScreenPercentage=100")
        $idle = Get-UsedVideoMemory

        $started = Get-Date
        $profiles = Join-Path $root 'Saved\Profiling\CSV'
        $script:profile = $null
        # The profile is complete once its last line, the metadata, is written.
        $peak = Invoke-Game ($common + "-csvCaptureFrames=$Frames") {
            $script:profile = Get-ChildItem $profiles -Filter *.csv -ErrorAction SilentlyContinue | Where-Object LastWriteTime -gt $started | Select-Object -First 1
            $script:profile -and ((Get-Content $script:profile.FullName -Tail 1) -match '^\[')
        }
        if (-not $script:profile) { throw "$level with hair $hair closed without a result. See Saved\Logs." }
        $csv = Join-Path $out "$level-$hair.csv"
        Copy-Item $script:profile.FullName $csv -Force

        # A second, untimed run saves frames; the last is kept once lighting and textures have settled.
        $started = Get-Date
        $shots = Join-Path $root 'Saved\Screenshots'
        $find = { Get-ChildItem $shots -Recurse -Filter MovieFrame*.png -ErrorAction SilentlyContinue | Where-Object LastWriteTime -gt $started | Sort-Object LastWriteTime }
        $null = Invoke-Game ($common + @('-benchmark', '-fps=30', '-dumpmovie')) { @(& $find).Count -ge 240 }
        $frames = @(& $find)
        if ($frames.Count -gt 1) {
            Copy-Item $frames[-2].FullName (Join-Path $out "$level-$hair.png") -Force   # the last may be half written
            $frames | Remove-Item
        } else { Write-Warning "No picture was saved for $level with hair $hair" }

        & (Join-Path $PSScriptRoot 'summarize.ps1') -Csv $csv |
            Select-Object @{n = 'Level'; e = { $level } }, @{n = 'Hair'; e = { $hair } }, *, @{n = 'PeakVideoMemoryMB'; e = { $peak } }, @{n = 'VideoMemoryBeforeMB'; e = { $idle } }
    }
}
$results | Export-Csv (Join-Path $out 'results.csv') -NoTypeInformation
$results | Format-Table -AutoSize
