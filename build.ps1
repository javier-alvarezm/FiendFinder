param([string]$Destination = (Join-Path $PSScriptRoot 'dist'))
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    $revision = git rev-parse --short HEAD
    if ($LASTEXITCODE) { throw 'Run from a Git checkout.' }
    if (git status --porcelain) { throw 'Commit the intended changes first so the source archive matches the build.' }
    $version = ([xml](Get-Content desktop/FiendFinder.csproj -Raw)).Project.PropertyGroup.Version
    $tag = git tag --points-at HEAD --list "v$version"
    $label = if ($tag) { $tag } else { "v$version-dev.$revision" }
    $stage = Join-Path $PSScriptRoot 'build'
    New-Item -ItemType Directory -Path $stage -Force | Out-Null
    node bundle.cjs
    if ($LASTEXITCODE) { throw 'Map bundle failed.' }
    foreach ($variant in 'regular','portable') {
        $sc = ($variant -eq 'portable').ToString().ToLowerInvariant()
        $target = Join-Path $stage $variant
        dotnet publish desktop/FiendFinder.csproj -c Release -r win-x64 --self-contained $sc -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=$sc -p:DebugType=None "-p:InformationalVersion=$($label.Substring(1))+$revision" -p:IncludeSourceRevisionInInformationalVersion=false -o $target
        if ($LASTEXITCODE) { throw "Build failed for $variant" }
        $exe = Join-Path $target 'FiendFinder.exe'
        $test = Start-Process -FilePath $exe -ArgumentList '--self-test' -WorkingDirectory $stage -WindowStyle Hidden -PassThru
        if (!$test.WaitForExit(30000) -or $test.ExitCode -ne 0) { throw "Self-test failed for $variant" }
        $name = if ($sc -eq 'true') {'FiendFinder-Portable.exe'} else {'FiendFinder.exe'}
        Copy-Item -LiteralPath $exe -Destination (Join-Path $stage $name) -Force
    }
    Copy-Item desktop/FiendFinder.html $stage -Force
    git archive --format=zip --output=build/FiendFinder-source.zip HEAD
    if ($LASTEXITCODE) { throw 'Git archive failed.' }
    "$label ($revision)" | Set-Content (Join-Path $stage 'VERSION.txt')
    $files = 'FiendFinder.exe','FiendFinder-Portable.exe','FiendFinder.html','FiendFinder-source.zip','VERSION.txt'
    $files | ForEach-Object { "$((Get-FileHash (Join-Path $stage $_)).Hash.ToLowerInvariant())  $_" } | Set-Content (Join-Path $stage 'SHA256SUMS.txt')
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    foreach ($file in $files + 'SHA256SUMS.txt') {
        Copy-Item -LiteralPath (Join-Path $stage $file) -Destination (Join-Path $Destination $file) -Force
    }
    Write-Output "$label ($revision) -> $Destination"
} finally { Pop-Location }
