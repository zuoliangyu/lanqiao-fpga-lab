# Export a Cyclone IV E functional netlist from a self-contained Quartus project.
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position=0)][string]$Project,
    [string]$OutputDirectory = (Get-Location).Path,
    [string]$QuartusBin = 'D:\intelFPGA\18.1\quartus\bin64',
    [switch]$Synthesize,
    [switch]$Force
)
$ErrorActionPreference = 'Stop'
$qpf = Get-Item -LiteralPath $Project
if ($qpf.Extension -ne '.qpf') { throw 'Specify a .qpf file.' }
$revisions = @(Select-String -LiteralPath $qpf.FullName -Pattern '^\s*PROJECT_REVISION\s*=\s*"([^"]+)"' |
    ForEach-Object { $_.Matches[0].Groups[1].Value })
$name = $qpf.BaseName
if ($revisions.Count -ne 1 -or $revisions[0] -ne $name -or $name -notmatch '^[A-Za-z0-9_][A-Za-z0-9_.-]*$') {
    throw 'Use one ASCII revision matching the .qpf base name.'
}
$src = $qpf.DirectoryName
if (!(Test-Path -LiteralPath "$src\$name.qsf" -PathType Leaf)) { throw "Missing $name.qsf" }
if (!$Synthesize -and !(Test-Path -LiteralPath "$src\db" -PathType Container)) {
    throw 'No Quartus database. Use -Synthesize to run Analysis & Synthesis first.'
}
$bin = (Resolve-Path -LiteralPath $QuartusBin).Path
$eda = (Get-Item -LiteralPath "$bin\quartus_eda.exe").FullName
if ($Synthesize) { $map = (Get-Item -LiteralPath "$bin\quartus_map.exe").FullName }
$dest = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
$file = Join-Path $dest "$name.vo"
if ((Test-Path -LiteralPath $file) -and !$Force) { throw "File exists: $file. Use -Force to replace it." }

# Quartus 18.1 cannot reliably handle non-ASCII project paths.
$tempBase = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).Path.TrimEnd('\')
if ($tempBase -match '[^\x20-\x7E]') { throw 'Set TEMP to an ASCII path for Quartus 18.1.' }
$work = Join-Path $tempBase ("ct137a-export-" + [guid]::NewGuid().ToString('N'))
if ($work.StartsWith($src + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'TEMP must be outside the project.' }
$null = New-Item -ItemType Directory -Path $work
try {
    # The combined lesson has Project/prj and Project/src as siblings.
    $staged = Join-Path $work 'prj'
    $null = New-Item -ItemType Directory -Path $staged
    $qsfText = Get-Content -LiteralPath (Join-Path $src "$name.qsf") -Raw
    if ($qsfText -match '\.\.[/\\]src[/\\]') {
        $srcTree = Join-Path (Split-Path -Parent $src) 'src'
        if (!(Test-Path -LiteralPath $srcTree -PathType Container)) { throw 'Missing sibling src directory' }
        Copy-Item -LiteralPath $srcTree -Destination (Join-Path $work 'src') -Recurse
    }
    # Keep the source tree intact. A fresh run never reuses copied db files.
    foreach ($child in (Get-ChildItem -LiteralPath $src -Force)) {
        if ($child.Name -in @('incremental_db','output_files','.git','simulation','out')) { continue }
        if ($Synthesize -and $child.Name -eq 'db') { continue }
        Copy-Item -LiteralPath $child.FullName -Destination $staged -Recurse -Force
    }
    Push-Location -LiteralPath $staged
    try {
        if ($Synthesize) {
            & $map $name --parallel=2 --write_settings_files=off
            if ($LASTEXITCODE) { throw "quartus_map failed ($LASTEXITCODE)." }
        }
        & $eda $name --simulation --tool=modelsim --format=verilog --functional=on --output_directory=out --write_settings_files=off
        if ($LASTEXITCODE) { throw "quartus_eda failed ($LASTEXITCODE). Check the database or try -Synthesize." }
        $vo = Get-Item -LiteralPath "$staged\out\$name.vo"
        if (!$vo.Length) { throw 'Empty netlist.' }
        $null = [IO.Directory]::CreateDirectory($dest)
        [IO.File]::Copy($vo.FullName, $file, [bool]$Force)
        Write-Output "Exported $file"
    } finally {
        Pop-Location
    }
} finally {
    if ((Resolve-Path -LiteralPath $work).Path -eq $work -and (Split-Path -Parent $work) -eq $tempBase -and
        (Split-Path -Leaf $work) -match '^ct137a-export-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $work -Recurse -Force
    }
}

