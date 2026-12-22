// Solo para la app de la tele (la extensión de Brave no lo usa).
//
// El motor web de la tele no recibe la llave de la pista en HD: Mercado Play no se la da a un
// reproductor sin video protegido por hardware. Si el reproductor alcanza a pedir un trozo en HD
// antes de enterarse, se queda en «Cargando» para siempre. Aquí se quita la pista en HD del
// manifiesto antes de que el reproductor lo lea; el capítulo queda en 480p como máximo.
(() => {
  'use strict';
  const ALTO_MAXIMO = 480;

  function sinHD(texto) {
    if (typeof texto !== 'string' || !texto.includes('<MPD')) return texto;
    const doc = new DOMParser().parseFromString(texto, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return texto;
    let quitadas = 0;
    for (const conjunto of [...doc.getElementsByTagName('AdaptationSet')]) {
      // Los anuncios van sin cifrar y no estorban: solo se toca lo protegido.
      if (!conjunto.getElementsByTagName('ContentProtection').length) continue;
      for (const pista of [...conjunto.getElementsByTagName('Representation')]) {
        if (Number(pista.getAttribute('height') || conjunto.getAttribute('height')) > ALTO_MAXIMO) {
          pista.remove();
          quitadas += 1;
        }
      }
      if (!conjunto.getElementsByTagName('Representation').length) conjunto.remove();
    }
    return quitadas ? new XMLSerializer().serializeToString(doc) : texto;
  }

  // La última respuesta filtrada, para no rehacer el trabajo cada vez que la leen.
  let visto = null;
  let limpio = null;
  const filtrar = (texto) => {
    if (texto !== visto) {
      visto = texto;
      try {
        limpio = sinHD(texto);
      } catch (e) {
        limpio = texto; // ante la duda, el manifiesto pasa tal cual
      }
      if (limpio !== texto) console.log('[Chau Juguetes TV] pista en HD quitada del manifiesto');
    }
    return limpio;
  };
  const esManifiesto = (url) => String(url).split('?')[0].endsWith('.mpd');

  const pedir = window.fetch;
  window.fetch = async function (recurso, opciones) {
    const respuesta = await pedir.call(this, recurso, opciones);
    if (!esManifiesto((recurso && recurso.url) || recurso) || !respuesta.ok) return respuesta;
    const texto = await respuesta.clone().text();
    const nuevo = filtrar(texto);
    if (nuevo === texto) return respuesta;
    const otra = new Response(nuevo, {
      status: respuesta.status,
      statusText: respuesta.statusText,
      headers: respuesta.headers,
    });
    Object.defineProperty(otra, 'url', { value: respuesta.url }); // de ahí salen las rutas de los trozos
    return otra;
  };

  const abrir = XMLHttpRequest.prototype.open;
  const leerTexto = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText').get;
  const leerRespuesta = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'response').get;
  XMLHttpRequest.prototype.open = function (metodo, url, ...resto) {
    if (esManifiesto(url)) {
      Object.defineProperty(this, 'responseText', {
        configurable: true,
        get: () => filtrar(leerTexto.call(this)),
      });
      Object.defineProperty(this, 'response', {
        configurable: true,
        get: () => {
          const r = leerRespuesta.call(this);
          if (typeof r === 'string') return filtrar(r);
          if (!(r instanceof ArrayBuffer)) return r;
          const texto = new TextDecoder().decode(r);
          const nuevo = filtrar(texto);
          // Si no cambió nada se devuelven los bytes originales, sin pasar por texto.
          return nuevo === texto ? r : new TextEncoder().encode(nuevo).buffer;
        },
      });
    }
    return abrir.call(this, metodo, url, ...resto);
  };
})();
