param(
    [string]$Destination = (Join-Path $PSScriptRoot 'dist'),
    [ValidatePattern('^[0-9a-fA-F]{40}$')]
    [string]$SigningThumbprint,
    [string]$TimestampUrl = 'http://timestamp.digicert.com'
)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    if ($SigningThumbprint) {
        $cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert |
            Where-Object { $_.Thumbprint -eq $SigningThumbprint -and $_.HasPrivateKey }
        if (!$cert -or !$cert.Verify()) {
            throw 'A valid trusted code-signing certificate with a private key is required in CurrentUser\My.'
        }
        $signTool = (Get-Command signtool.exe -CommandType Application -ErrorAction Stop).Source
    } else {
        Write-Warning 'Unsigned build. Use -SigningThumbprint for an Authenticode release.'
    }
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
        if ($SigningThumbprint) {
            & $signTool sign /sha1 $SigningThumbprint /fd SHA256 /tr $TimestampUrl /td SHA256 $exe
            if ($LASTEXITCODE) { throw "Signing failed for $variant" }
            $signature = Get-AuthenticodeSignature -LiteralPath $exe
            if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate -or
                $signature.SignerCertificate.Thumbprint -ne $SigningThumbprint) {
                throw "Signature or timestamp verification failed for $variant"
            }
        }
        $test = Start-Process -FilePath $exe -ArgumentList '--self-test' -WorkingDirectory $stage -WindowStyle Hidden -PassThru
        if (!$test.WaitForExit(30000) -or $test.ExitCode -ne 0) { throw "Self-test failed for $variant" }
        $name = if ($sc -eq 'true') {'FiendFinder-Live-Portable.exe'} else {'FiendFinder-Live.exe'}
        Copy-Item -LiteralPath $exe -Destination (Join-Path $stage $name) -Force
    }
    Copy-Item desktop/FiendFinder.html (Join-Path $stage 'FiendFinder-Live.html') -Force
    git archive --format=zip --output=build/FiendFinder-Live-source.zip HEAD
    if ($LASTEXITCODE) { throw 'Git archive failed.' }
    "$label ($revision)" | Set-Content (Join-Path $stage 'VERSION-Live.txt')
    $files = 'FiendFinder-Live.exe','FiendFinder-Live-Portable.exe','FiendFinder-Live.html','FiendFinder-Live-source.zip','VERSION-Live.txt'
    $files | ForEach-Object { "$((Get-FileHash (Join-Path $stage $_)).Hash.ToLowerInvariant())  $_" } | Set-Content (Join-Path $stage 'SHA256SUMS-Live.txt')
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    foreach ($file in $files + 'SHA256SUMS-Live.txt') {
        Copy-Item -LiteralPath (Join-Path $stage $file) -Destination (Join-Path $Destination $file) -Force
    }
    Write-Output "$label ($revision) -> $Destination"
} finally { Pop-Location }
