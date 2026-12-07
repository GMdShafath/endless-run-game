# Builds dist\CitySprint.apk (debug-signed) without Gradle or any downloads.
#   powershell -ExecutionPolicy Bypass -File android\build-apk.ps1
# Needs a JDK (11+) and an Android SDK with build-tools and a platform.
param(
    [string]$Sdk = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:USERPROFILE\android-tools\sdk" }),
    [string]$VersionName = "1.0",
    [int]$VersionCode = 1
)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$root = Split-Path $here -Parent
$bt = (Get-ChildItem "$Sdk\build-tools" | Sort-Object Name | Select-Object -Last 1).FullName
$jar = (Get-ChildItem "$Sdk\platforms" | Sort-Object Name | Select-Object -Last 1).FullName + '\android.jar'
$keystore = "$env:USERPROFILE\.android\debug.keystore"

function Invoke-Step($exe) {
    & $exe @args
    if ($LASTEXITCODE -ne 0) { throw "$exe failed ($LASTEXITCODE)" }
}

$build = Join-Path $here 'build'
if (Test-Path $build) { Remove-Item $build -Recurse -Force }
$www = "$build\assets\www"
New-Item -ItemType Directory -Force $www, "$build\classes", "$build\dex", "$root\dist" | Out-Null

# the web game, exactly as it runs in the browser
Copy-Item "$root\index.html", "$root\manifest.webmanifest" $www
foreach ($dir in 'css', 'js', 'vendor', 'assets') { Copy-Item "$root\$dir" $www -Recurse }

Invoke-Step "$bt\aapt2.exe" compile --dir "$here\res" -o "$build\res.zip"
Invoke-Step "$bt\aapt2.exe" link -o "$build\unaligned.apk" -I $jar --manifest "$here\AndroidManifest.xml" `
    --min-sdk-version 24 --target-sdk-version 34 --version-code $VersionCode --version-name $VersionName --debug-mode "$build\res.zip"

$sources = (Get-ChildItem "$here\src" -Recurse -Filter *.java).FullName
Invoke-Step javac -nowarn -encoding UTF-8 --release 8 -classpath $jar -d "$build\classes" $sources
$classes = (Get-ChildItem "$build\classes" -Recurse -Filter *.class).FullName
Invoke-Step "$bt\d8.bat" --min-api 24 --lib $jar --output "$build\dex" $classes

# aapt2's -A option writes backslashes into asset paths on Windows (the app then
# cannot find any file), so assets are added here with explicit forward slashes.
Copy-Item "$build\dex\classes.dex" $build
Push-Location $build
try {
    $entries = @('classes.dex') + @(Get-ChildItem assets -Recurse -File | ForEach-Object {
        $_.FullName.Substring($build.Length + 1).Replace('\', '/') })
    Invoke-Step "$bt\aapt.exe" add "$build\unaligned.apk" $entries | Out-Null
    if (@(& "$bt\aapt.exe" list "$build\unaligned.apk" | Where-Object { $_.Contains('\') }).Count) { throw 'APK contains backslash paths' }
} finally { Pop-Location }

Invoke-Step "$bt\zipalign.exe" -f -p 4 "$build\unaligned.apk" "$build\aligned.apk"

if (-not (Test-Path $keystore)) {
    Invoke-Step keytool -genkeypair -keystore $keystore -storepass android -keypass android -alias androiddebugkey `
        -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
}
$out = "$root\dist\CitySprint.apk"
Invoke-Step "$bt\apksigner.bat" sign --ks $keystore --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out $out "$build\aligned.apk"
Invoke-Step "$bt\apksigner.bat" verify $out
Remove-Item "$out.idsig" -ErrorAction SilentlyContinue
"Built $out ({0:N1} MB)" -f ((Get-Item $out).Length / 1MB)
