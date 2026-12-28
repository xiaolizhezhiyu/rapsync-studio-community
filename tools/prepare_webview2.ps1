# Install the pinned SDK under desktop/ without touching system settings.
param([string] $Package)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$desktop = Join-Path $root 'desktop'
$target = Join-Path $desktop 'webview2'
$version = '1.0.2903.40'
$expected = 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'
if (Test-Path -LiteralPath $target) { throw "SDK directory already exists: $target" }
[void][IO.Directory]::CreateDirectory($desktop)
if (!$Package) {
    $Package = Join-Path $desktop "webview2-$version.nupkg"
    if (!(Test-Path -LiteralPath $Package)) {
        $uri = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
        Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile $Package
    }
}
$archive = (Resolve-Path -LiteralPath $Package).Path
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) {
    throw 'Unexpected WebView2 package. Verify the version and the download before retrying.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($archive, $target)
Write-Output "WebView2 SDK $version ready in $target"
