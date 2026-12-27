param(
    [ValidateSet('clean', 'demo')]
    [string]$Variant = 'clean'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# Resolve the Android SDK. Override with ANDROID_HOME or ANDROID_SDK_ROOT if needed.
$sdk = $env:ANDROID_HOME
if (-not $sdk) { $sdk = $env:ANDROID_SDK_ROOT }
if (-not $sdk) { $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (-not (Test-Path -LiteralPath $sdk)) { throw 'Android SDK not found. Set ANDROID_HOME.' }

function Find-Jdk {
    $candidates = @()
    if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
    $candidates += (Join-Path $env:ProgramFiles 'Android\Android Studio\jbr')
    $candidates += (Join-Path $env:ProgramFiles 'Java\jdk-17.0.2')
    foreach ($dir in $candidates) {
        if ($dir -and (Test-Path -LiteralPath (Join-Path $dir 'bin\javac.exe'))) { return $dir }
    }
    $javac = Get-Command javac -ErrorAction SilentlyContinue
    if ($javac) { return (Split-Path -Parent (Split-Path -Parent $javac.Source)) }
    throw 'JDK not found. Set JAVA_HOME to a JDK with javac.'
}

$jdk = Find-Jdk
# d8 / apksigner shell wrappers rely on JAVA_HOME, so publish the resolved JDK to children.
$env:JAVA_HOME = $jdk
$env:Path = (Join-Path $jdk 'bin') + ';' + $env:Path
$javac = Join-Path $jdk 'bin\javac.exe'
$jar = Join-Path $jdk 'bin\jar.exe'
$keytool = Join-Path $jdk 'bin\keytool.exe'

$buildTools = Get-ChildItem -LiteralPath (Join-Path $sdk 'build-tools') -Directory |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'aapt2.exe') } |
    Sort-Object { [version]($_.Name -replace '[^0-9.]', '') } -Descending |
    Select-Object -First 1
if (-not $buildTools) { throw 'Android build-tools with aapt2 not found.' }
$bt = $buildTools.FullName
$aapt2 = Join-Path $bt 'aapt2.exe'
$d8 = Join-Path $bt 'd8.bat'
$zipalign = Join-Path $bt 'zipalign.exe'
$apksigner = Join-Path $bt 'apksigner.bat'

# Prefer the stable API 36 platform; fall back to the newest installed platform.
$androidJar = Join-Path $sdk 'platforms\android-36\android.jar'
$platformName = 'android-36'
if (-not (Test-Path -LiteralPath $androidJar)) {
    $platform = Get-ChildItem -LiteralPath (Join-Path $sdk 'platforms') -Directory |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'android.jar') } |
        Sort-Object Name -Descending | Select-Object -First 1
    if (-not $platform) { throw 'No Android platform (android.jar) found.' }
    $androidJar = Join-Path $platform.FullName 'android.jar'
    $platformName = $platform.Name
}

$build = Join-Path $root 'build'
$gen = Join-Path $build 'gen'
$classesDir = Join-Path $build 'classes'
$dexDir = Join-Path $build 'dex'
$manifest = Join-Path $root 'app\src\main\AndroidManifest.xml'
$resDir = Join-Path $root 'app\src\main\res'
$srcDir = Join-Path $root 'app\src\main\java'
$assetsDir = Join-Path $root 'app\src\main\assets'
$distDir = Join-Path $root 'dist'
$outApk = if ($Variant -eq 'clean') { Join-Path $distDir 'KiloDiary.apk' } else { Join-Path $distDir 'KiloDiary-demo.apk' }

if (Test-Path -LiteralPath $build) { Remove-Item -LiteralPath $build -Recurse -Force }
New-Item -ItemType Directory -Force -Path $gen, $classesDir, $dexDir, $distDir | Out-Null

# The official default build is clean: it starts with no sample records and hides
# the demo-data restore action. The demo variant is a developer-only test fixture
# for local E2E; it is never published in a Release. Stage the tiny clean flag override.
$assetRoot = Join-Path $root 'app\src\main'
if ($Variant -eq 'clean') {
    $assetRoot = Join-Path $build 'variant-assets'
    $stageAssets = Join-Path $assetRoot 'assets'
    Copy-Item -LiteralPath (Join-Path $root 'app\src\main\assets') -Destination $stageAssets -Recurse -Force
    Copy-Item -LiteralPath (Join-Path $root 'scripts\variants\clean-build.js') -Destination (Join-Path $stageAssets 'www\js\build.js') -Force
}

Write-Host "Variant:     $Variant"
Write-Host "SDK:         $sdk"
Write-Host "Platform:    $platformName"
Write-Host "Build-tools: $($buildTools.Name)"
Write-Host "JDK:         $jdk"

# 1. Compile resources and link the APK skeleton (also generates R.java).
$resZip = Join-Path $build 'resources.zip'
$aapt2Args = @('compile', '--dir', $resDir, '-o', $resZip)
& $aapt2 @aapt2Args
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed.' }

$skeleton = Join-Path $build 'app-skeleton.apk'
$aapt2LinkArgs = @('link', '-o', $skeleton, '-I', $androidJar, '--manifest', $manifest,
    '-R', $resZip, '--java', $gen, '--min-sdk-version', '26', '--target-sdk-version', '34',
    '--version-code', '2', '--version-name', '1.0.1', '--auto-add-overlay')
& $aapt2 @aapt2LinkArgs
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed.' }

# 2. Compile Java against the Android framework only (no Maven dependencies).
$javaFiles = @(Get-ChildItem -Path $srcDir, $gen -Recurse -Filter '*.java' | ForEach-Object { $_.FullName })
$javacArgs = @('-encoding', 'UTF-8', '-source', '8', '-target', '8', '-Xlint:-options',
    '-classpath', $androidJar, '-d', $classesDir) + $javaFiles
& $javac @javacArgs
if ($LASTEXITCODE -ne 0) { throw 'javac failed.' }

# 3. Convert class files to DEX and add the DEX to the APK.
$classFiles = @(Get-ChildItem -LiteralPath $classesDir -Recurse -Filter '*.class' | ForEach-Object { $_.FullName })
$d8Args = @('--min-api', '26', '--lib', $androidJar, '--output', $dexDir) + $classFiles
& $d8 @d8Args
if ($LASTEXITCODE -ne 0) { throw 'd8 failed.' }

$unaligned = Join-Path $build 'app-unaligned.apk'
Copy-Item -LiteralPath $skeleton -Destination $unaligned -Force
& $jar uf $unaligned -C $dexDir classes.dex
if ($LASTEXITCODE -ne 0) { throw 'Adding classes.dex failed.' }
# Add offline web assets through jar so ZIP entry names use forward slashes (AssetManager-compatible).
& $jar uf $unaligned -C $assetRoot assets
if ($LASTEXITCODE -ne 0) { throw 'Adding web assets failed.' }

# 4. Align and sign with the standard Android debug keystore. A debug-signed
# signed APK is ready to sideload; for a store release, replace the debug keystore.
$aligned = Join-Path $build 'app-aligned.apk'
& $zipalign -f 4 $unaligned $aligned
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed.' }

$keystore = Join-Path $env:USERPROFILE '.android\debug.keystore'
if (-not (Test-Path -LiteralPath $keystore)) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $keystore) | Out-Null
    $ktArgs = @('-genkeypair', '-keystore', $keystore, '-storepass', 'android', '-keypass', 'android',
        '-alias', 'androiddebugkey', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
        '-dname', 'CN=Android Debug,O=Android,C=US')
    & $keytool @ktArgs
    if ($LASTEXITCODE -ne 0) { throw 'Could not create debug keystore.' }
}

$signArgs = @('sign', '--ks', $keystore, '--ks-pass', 'pass:android', '--key-pass', 'pass:android',
    '--ks-key-alias', 'androiddebugkey', '--v4-signing-enabled', 'false', '--out', $outApk, $aligned)
& $apksigner @signArgs
if ($LASTEXITCODE -ne 0) { throw 'apksigner sign failed.' }
& $apksigner verify --verbose $outApk
if ($LASTEXITCODE -ne 0) { throw 'apksigner verification failed.' }

Write-Host ''
Write-Host "Built: $outApk"
Write-Host "Size:  $([math]::Round((Get-Item -LiteralPath $outApk).Length / 1KB, 1)) KB"
