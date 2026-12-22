# Chau Juguetes: adblock para Mercado Libre Play

Bloqueador de anuncios para **Mercado Libre Play** (Mercado Play) Perú. Salta la publicidad de series y películas, para quien no aguanta ver los mismos tres comerciales una y otra vez.

- **En la computadora:** extensión para Brave y Chrome.
- **En la tele:** app para Android TV con el mismo código. [Descarga el APK](https://github.com/Pabloesnoob100/chau-juguetes/releases/latest) o mira la carpeta [`tv/`](tv/).

## Qué hace

- Salta los anuncios del inicio y de la mitad del capítulo.
- Quita el anuncio que aparece al pausar.
- Pone el audio en español latino. La página elige tu idioma cuando todavía suena el anuncio del inicio, que viene marcado en inglés, y el capítulo sigue en inglés. Si cambias el idioma a mano, se respeta hasta el siguiente capítulo o tanda de anuncios.
- Corrige el «seguir viendo»: al pausar, la página guarda tu posición contando los anuncios y luego arranca adelantada. La extensión los descuenta antes de que se envíe, así que **cambia lo que queda guardado de tu avance**.

## Cómo quitar los anuncios en Brave o Chrome

1. En esta página, botón verde **Code → Download ZIP**, y descomprime el archivo.
2. Abre `brave://extensions` (en Chrome, `chrome://extensions`).
3. Activa el **modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y elige la carpeta.
5. Recarga la pestaña de Mercado Play.

La extensión no sirve para las apps oficiales de televisor ni de celular. Para Android TV está la [app de la carpeta `tv/`](tv/).

## Qué toca y qué no

- Solo actúa en `play.mercadolibre.com.pe`. No bloquea la publicidad de la tienda de Mercado Libre.
- No pide permisos adicionales y no manda nada a servidores ajenos a Mercado Play.
- Anota en tu navegador cuánto tarda cada salto, para poder afinarla. Se consulta con `chauJuguetes.resumen()` en la consola, se borra con `chauJuguetes.borrar()` y se apaga poniendo `REGISTRAR = false` en `saltar.js`.

## Estado

Probada en Brave hasta la versión 1.3. Lo agregado después (1.4 a 1.8) se probó en un simulador y, los saltos y el audio, en la app de Android TV; falta confirmarlo en Brave.

Depende de cómo está hecha la página hoy: si la cambian, puede dejar de funcionar, y no hay garantía de que se arregle. Para otros países habría que agregar su dominio en `manifest.json` (no probado).

## Aviso

No tiene ninguna relación con Mercado Libre. Se comparte tal cual, sin garantías. Usarla puede ir contra los términos del servicio; hazlo bajo tu responsabilidad.
