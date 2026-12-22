# Chau Juguetes TV: Mercado Libre Play sin anuncios en Android TV (en prueba)

App para Android TV que abre la web de Mercado Play (Mercado Libre Play) con el mismo
[`saltar.js`](../saltar.js) de la [extensión](../README.md): salta los anuncios y pone el audio
en español latino. Las flechas del control saltan entre tarjetas y botones, como en una app de
tele, y al abrirla vuelve al último capítulo que se puso (la web recuerda el minuto). No
descarga ni guarda el contenido: es un navegador de un solo sitio, y se entra con la propia
cuenta.

**Se ve en 480p como máximo.** El motor web de la tele no recibe la llave de la pista en HD, y
si el reproductor llega a pedirla se queda en «Cargando». [`tele.js`](tele.js) la quita del
manifiesto. La app oficial sí llega a HD, con anuncios.

**Estado:** probada en una Xiaomi con Android 11. Reproduce, salta los anuncios del inicio y
del medio, pone el audio en español latino y se maneja con las flechas y OK. El anuncio del
inicio deja cerca de 1 s en negro; los del medio suelen saltarse sin pantalla negra, aunque a
veces se ven 2 a 4 s. Falta probar a fondo mantener OK (puntero) y Atrás. Una vez, al
reabrirla, quedó cargando sin arrancar.

Necesita una versión reciente de «Android System WebView».

## Descargar

El APK ya compilado está en [Releases](https://github.com/Pabloesnoob100/chau-juguetes/releases/latest),
con los pasos para instalarlo. Más abajo está cómo compilarlo por tu cuenta.

## Control

| Botón | En el inicio, las series y las fichas | En el capítulo |
|---|---|---|
| Flechas | Saltan a la tarjeta o el botón vecino ([`flechas.js`](flechas.js)) | Izquierda y derecha: 10 s atrás o adelante. Arriba y abajo: muestran el puntero |
| OK | Abre lo marcado | Pausa o sigue |
| Mantener OK | Cambia a un puntero, como un mouse, y de vuelta | Igual |
| Atrás | Cierra una lista abierta, vuelve o sale | Vuelve; si la app abrió ahí, va al inicio |

En páginas de fuera de Mercado Play (como la de iniciar sesión) se usa el puntero, que se
esconde solo a los 5 segundos.

## Compilar (Windows)

Las herramientas van en `%USERPROFILE%\android-herramientas`. Son zips; no se instala nada.

| Carpeta | Qué va dentro |
|---|---|
| `jdk` | Microsoft Build of OpenJDK 17 (zip), descomprimido |
| `platform` | `platform-34-ext7_r03.zip` de Google, descomprimido |
| `build-tools` | `build-tools_r34-windows.zip` de Google, descomprimido |
| `libs` | `androidx.webkit` 1.12.1 y `androidx.core` 1.1.0: el `classes.jar` de cada uno, en su carpeta |

```powershell
powershell -ExecutionPolicy Bypass -File .\tv\compilar.ps1
```

El APK queda en `tv\build\chau-juguetes-tv.apk`. La llave de firma se crea la primera vez en
`android-herramientas\claves`; si se pierde, hay que desinstalar la app antes de poner otra
versión.

## Instalar en la tele

Con la depuración por red activada en la tele:

```powershell
adb connect IP-DE-LA-TELE:5555
```

```powershell
adb install -r .\tv\build\chau-juguetes-tv.apk
```

La compilación normal permite inspeccionar desde la PC la página, con tu sesión abierta
(`chrome://inspect`). Para usarla a diario, compila agregando `-SinDepuracion`.
