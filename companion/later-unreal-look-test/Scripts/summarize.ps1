# Turns one of Unreal's CSV profiles into the numbers in the README. Skips the first part, while things still load.
param([Parameter(Mandatory)][string]$Csv, [double]$Skip = 0.4)
$ErrorActionPreference = 'Stop'

$lines = Get-Content $Csv
$names = $lines[0].Split(',')
$column = @{}
foreach ($name in 'FrameTime', 'GPUTime', 'GameThreadTime', 'RenderThreadTime') { $column[$name] = [array]::IndexOf($names, $name) }
if ($column.FrameTime -lt 0) { throw "No FrameTime column in $Csv" }

# The file ends with a repeated header and a metadata line, which aren't numbers.
$rows = @(foreach ($line in $lines | Select-Object -Skip 1) {
    $cells = $line.Split(',')
    $value = 0.0
    if ($cells.Count -ge $names.Count -and [double]::TryParse($cells[$column.FrameTime], [Globalization.NumberStyles]::Float, [cultureinfo]::InvariantCulture, [ref]$value)) { , $cells }
})
$rows = @($rows | Select-Object -Skip ([int]($rows.Count * $Skip)))
if ($rows.Count -lt 100) { throw "Only $($rows.Count) usable frames in $Csv" }

function Average($name) {
    if ($column[$name] -lt 0) { return $null }
    $i = $column[$name]
    [math]::Round(($rows | ForEach-Object { [double]::Parse($_[$i], [cultureinfo]::InvariantCulture) } | Measure-Object -Average).Average, 2)
}
$sorted = @($rows | ForEach-Object { [double]::Parse($_[$column.FrameTime], [cultureinfo]::InvariantCulture) } | Sort-Object)
$slow = $sorted[[math]::Min($sorted.Count - 1, [int][math]::Floor($sorted.Count * 0.99))]
$frame = Average 'FrameTime'
[pscustomobject]@{
    Frames = $rows.Count; AverageFps = [math]::Round(1000 / $frame, 1); Slowest1PercentFps = [math]::Round(1000 / $slow, 1)
    FrameMs = $frame; GpuMs = Average 'GPUTime'; GameMs = Average 'GameThreadTime'; RenderMs = Average 'RenderThreadTime'
}
