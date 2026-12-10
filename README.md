# Chau Juguetes

Extensión para Brave y Chrome que salta los anuncios de **Mercado Play Perú**. Para quien no aguanta ver los mismos tres comerciales una y otra vez.

## Qué hace

- Salta los cortes publicitarios del inicio y de la mitad del capítulo.
- Quita el anuncio que aparece al pausar.
- Corrige el «seguir viendo»: al pausar, la página guarda tu posición contando los anuncios y luego arranca adelantada. La extensión los descuenta antes de que se envíe, así que **cambia lo que queda guardado de tu avance**.

## Instalarla

1. En esta página, botón verde **Code → Download ZIP**, y descomprime el archivo.
2. Abre `brave://extensions` (en Chrome, `chrome://extensions`).
3. Activa el **modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y elige la carpeta.
5. Recarga la pestaña de Mercado Play.

Solo funciona en el navegador de una computadora, no en las apps de televisor ni de celular.

## Qué toca y qué no

- Solo se ejecuta en `play.mercadolibre.com.pe`. No pide permisos adicionales y no manda nada a servidores ajenos a Mercado Play.
- Anota en tu navegador cuánto tarda cada salto, para poder afinarla. Se consulta con `chauJuguetes.resumen()` en la consola, se borra con `chauJuguetes.borrar()` y se apaga poniendo `REGISTRAR = false` en `saltar.js`.

## Estado

Probada en Brave hasta la versión 1.3. Lo agregado después (1.4 a 1.6) solo se probó en un simulador.

Depende de cómo está hecha la página hoy: si la cambian, puede dejar de funcionar, y no hay garantía de que se arregle. Para otros países habría que agregar su dominio en `manifest.json` (no probado).

## Aviso

No tiene ninguna relación con Mercado Libre. Se comparte tal cual, sin garantías. Usarla puede ir contra los términos del servicio; hazlo bajo tu responsabilidad.
