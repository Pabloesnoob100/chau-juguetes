# Compila la app de la tele y la deja en tv\build\chau-juguetes-tv.apk
# Herramientas en %USERPROFILE%\android-herramientas (ver README.md de esta carpeta).
# Con -SinDepuracion la pagina no se puede inspeccionar desde la PC.
param([switch]$SinDepuracion)

$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
$herr = if ($env:ANDROID_HERRAMIENTAS) { $env:ANDROID_HERRAMIENTAS } else { Join-Path $env:USERPROFILE 'android-herramientas' }

function Buscar($carpeta) {
    $d = Get-ChildItem (Join-Path $herr $carpeta) -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $d) { throw "Falta la carpeta $herr\$carpeta (ver README)" }
    $d.FullName
}
function Comprobar($paso) { if ($LASTEXITCODE) { throw "Fallo: $paso" } }

$jdk = Buscar 'jdk'
$bt = Buscar 'build-tools'
$androidJar = Join-Path (Buscar 'platform') 'android.jar'
$libs = @(Get-ChildItem (Join-Path $herr 'libs') -Recurse -Filter classes.jar | ForEach-Object { $_.FullName })
$java = "$jdk\bin\java.exe"
$javac = "$jdk\bin\javac.exe"

$obra = Join-Path $aqui 'build'
if (Test-Path $obra) { Remove-Item $obra -Recurse -Force }
$null = New-Item -ItemType Directory "$obra\assets", "$obra\clases", "$obra\pruebas", "$obra\dex"

# 1. La logica que no depende de Android se prueba en la PC
& $javac -encoding UTF-8 -d "$obra\pruebas" "$aqui\src\pe\chaujuguetes\tv\Cursor.java" "$aqui\src\pe\chaujuguetes\tv\Reglas.java" "$aqui\pruebas\Pruebas.java"
Comprobar 'compilar las pruebas'
& $java -cp "$obra\pruebas" pe.chaujuguetes.tv.Pruebas
Comprobar 'las pruebas'

# 2. El mismo saltar.js de la extension, mas lo que solo necesita la tele
Copy-Item (Join-Path $aqui '..\saltar.js') "$obra\assets\saltar.js"
Copy-Item (Join-Path $aqui 'tele.js') "$obra\assets\tele.js"
Copy-Item (Join-Path $aqui 'flechas.js') "$obra\assets\flechas.js"

# 3. Recursos y manifiesto
& "$bt\aapt2.exe" compile --dir "$aqui\res" -o "$obra\res.zip"
Comprobar 'aapt2 compile'
$depurar = @()
if (-not $SinDepuracion) { $depurar = @('--debug-mode') }
& "$bt\aapt2.exe" link -o "$obra\base.apk" -I $androidJar --manifest "$aqui\AndroidManifest.xml" -A "$obra\assets" @depurar "$obra\res.zip"
Comprobar 'aapt2 link'

# 4. Codigo: Java a dex
$fuentes = @(Get-ChildItem "$aqui\src" -Recurse -Filter *.java | ForEach-Object { $_.FullName })
& $javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$androidJar;$bt\core-lambda-stubs.jar" -classpath ($libs -join ';') -d "$obra\clases" $fuentes
Comprobar 'javac'
$clases = @(Get-ChildItem "$obra\clases" -Recurse -Filter *.class | ForEach-Object { $_.FullName })
& $java -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --min-api 26 --lib $androidJar --output "$obra\dex" $clases $libs
Comprobar 'd8'

# 5. Juntar, alinear y firmar (la llave es local y queda fuera del repositorio)
Get-ChildItem "$obra\dex" -Filter *.dex | ForEach-Object {
    & "$jdk\bin\jar.exe" --update --no-manifest --file "$obra\base.apk" -C "$obra\dex" $_.Name
    Comprobar 'jar'
}
& "$bt\zipalign.exe" -f 4 "$obra\base.apk" "$obra\alineado.apk"
Comprobar 'zipalign'
$llave = Join-Path $herr 'claves\chau-juguetes.keystore'
if (-not (Test-Path $llave)) {
    $null = New-Item -ItemType Directory (Split-Path $llave) -Force
    & "$jdk\bin\keytool.exe" -genkeypair -keystore $llave -storepass android -keypass android -alias chau -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Chau Juguetes'
    Comprobar 'keytool'
}
$apk = "$obra\chau-juguetes-tv.apk"
& $java -jar "$bt\lib\apksigner.jar" sign --ks $llave --ks-pass pass:android --key-pass pass:android --out $apk "$obra\alineado.apk"
Comprobar 'firmar'
& $java -jar "$bt\lib\apksigner.jar" verify $apk
Comprobar 'verificar la firma'

"APK listo: $apk ($([math]::Round((Get-Item $apk).Length / 1KB)) KB)"
