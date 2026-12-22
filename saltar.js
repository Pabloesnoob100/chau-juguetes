// Chau Juguetes: salta los cortes publicitarios de Mercado Play, quita el
// anuncio que sale al pausar, corrige dónde queda guardado «seguir viendo» y
// pone el audio en español latino.
//
// Los anuncios vienen pegados dentro del mismo video (por eso Brave no puede
// bloquearlos), pero el reproductor pide una lista con el segundo exacto donde
// empieza y termina cada corte. Aquí se lee esa lista y se salta cada corte.
//
// A los del medio se les gana la mano: justo antes de que empiecen se le pide al
// propio reproductor que salte, y pasa del capítulo al capítulo sin cargar los
// anuncios. La imagen no se tapa hasta que de verdad se mueve, así que la pantalla
// negra dura lo menos posible. El del inicio, y cualquiera en que eso falle, se
// salta adelantando el video por tramos: la duración llega solo hasta lo descargado.
//
// De cada salto se anota cuánto tardó en volver a verse el video, para afinar la
// extensión con datos reales. Queda en este navegador y no sale de aquí: en la
// consola de la página, chauJuguetes.resumen() o chauJuguetes.bajar().
(() => {
  'use strict';

  const ETIQUETA = '[Chau Juguetes]';
  const DESDE_CONTROL_S = 120;    // antes de este segundo no se usa el control
  const ANTICIPO_S = 0.4;         // cuánto antes del corte del medio se actúa, como mínimo
  const ANTICIPO_MAX_S = 1.2;     // y como máximo, si el reproductor tarda en obedecer
  const CLAVE_DEMORA = 'chauJuguetes.demora';
  const MARGEN_MS = 500;          // para que el reproductor registre que el corte empezó
  const ESPERA_CONTROL_MS = 4000; // si el reproductor no salta en esto, va por tramos
  const PACIENCIA_MS = 20000;     // si el salto se atasca, se vuelve a mostrar el video
  const IDIOMA_PLAZO_MS = 4000;   // cuánto se insiste en el español desde que cambian las pistas
  const REGISTRAR = true;         // anotar los tiempos de cada salto (al final del archivo)
  let cortes = [];                // [{ ini, fin }] en segundos del video
  let sesionDeCortes = '';        // de qué apertura del episodio son esos cortes
  let salto = null;               // el salto que está en marcha
  let controlSirve = true;        // se apaga si el reproductor no hace caso
  let ultimaPos = 0;              // por dónde iba el video
  let miDestino = -10;            // a dónde lo mandó la extensión
  let posAlPausar = -10;          // dónde estaba el video en la última pausa
  let demora = 0;                 // segundos que tarda en moverse desde que se le pide (se mide)
  let pistasVistas = '';          // qué pistas de audio había la última vez
  let insistirHasta = 0;          // hasta cuándo se vuelve a poner el español
  let negativa = null;            // la última vez que el control no sirvió, y por qué

  try {
    demora = Math.min(3, Math.max(0, Number(localStorage.getItem(CLAVE_DEMORA)) || 0));
  } catch (e) {
    // Sin almacenamiento se usa el anticipo mínimo.
  }

  // En un equipo lento se le pide antes, para que se mueva justo al llegar al corte.
  const anticipo = () => Math.min(ANTICIPO_MAX_S, Math.max(ANTICIPO_S, demora + 0.15));

  function aprender(segundos) {
    if (!(segundos >= 0 && segundos < 3)) return;
    demora = demora ? (demora + segundos) / 2 : segundos;
    try {
      localStorage.setItem(CLAVE_DEMORA, demora.toFixed(2));
    } catch (e) {
      // Queda para lo que dure la página.
    }
  }

  const fetchOriginal = window.fetch;

  window.fetch = async function (recurso, opciones) {
    let url = '';
    try {
      url = String(recurso && recurso.url ? recurso.url : recurso);
      if (url.includes('/v1/session/')) {
        cortes = []; // empieza otro capítulo
        ultimaPos = 0;
        pistasVistas = '';
        negativa = null;
        nuevaVisita();
        // Si la página cree que hay un bloqueador, pide un modo distinto que
        // podría venir sin la lista de cortes. Se pide siempre el modo normal.
        const cuerpo = JSON.parse(opciones.body);
        if (cuerpo.reportingMode === 'server') {
          anotarVisita({ modoServidor: true }); // la página sospecha de un bloqueador
          delete cuerpo.reportingMode;
          opciones = { ...opciones, body: JSON.stringify(cuerpo) };
        }
      }
    } catch (e) {
      // Si algo no calza, la petición sigue tal cual.
    }

    const respuesta = await fetchOriginal.call(this, recurso, opciones);

    if (url.includes('/v1/session/')) marcaVisita('sesion');
    if (url.includes('/v1/tracking/') && respuesta.ok) {
      marcaVisita('rastreo');
      // El final de la dirección identifica esta apertura del episodio.
      const sesion = url.split('?')[0].split('/').pop();
      respuesta.clone().json().then((datos) => guardarCortes(datos, sesion)).catch(() => {});
    }
    return respuesta;
  };

  // El anuncio al pausar (y el de cuenta regresiva) no viene dentro del video:
  // el reproductor lo carga solo si sus ajustes dicen que está encendido. Esos
  // ajustes se entregan con el interruptor apagado.
  const abrirOriginal = XMLHttpRequest.prototype.open;

  XMLHttpRequest.prototype.open = function (metodo, url, ...resto) {
    this.guardaPosicion = String(url).includes('/api/keepwatching');
    if (String(url).includes('/api/settings/player')) {
      for (const campo of ['response', 'responseText']) {
        const { get } = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, campo);
        Object.defineProperty(this, campo, {
          configurable: true,
          get() {
            return sinAnuncioDePausa(get.call(this));
          },
        });
      }
    }
    return abrirOriginal.call(this, metodo, url, ...resto);
  };

  // Fallo de la página: al pausar guarda la posición contando los anuncios, pero
  // al reabrir el capítulo la lee sin ellos y arranca adelantado. Antes de que
  // se envíe, se le restan los cortes que quedan atrás.
  const enviarOriginal = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.send = function (cuerpo) {
    return enviarOriginal.call(this, this.guardaPosicion ? sinContarAnuncios(cuerpo) : cuerpo);
  };

  function sinContarAnuncios(cuerpo) {
    try {
      const pedido = JSON.parse(cuerpo);
      const datos = pedido.data || pedido;
      const t = datos.currentPlaybackTime;
      // Solo si lo que va a guardar es la posición con anuncios. Si algún día la
      // página lo corrige, no coincidirá y no se toca.
      if (datos.eventType !== 'pause' || !(Math.abs(t - posAlPausar) < 1.5)) return cuerpo;
      let real = t;
      for (const c of cortes) real -= Math.min(Math.max(t - c.ini, 0), c.fin - c.ini);
      datos.currentPlaybackTime = Math.max(0, Math.floor(real));
      if (datos.currentPlaybackTime === t) return cuerpo;
      console.log(
        ETIQUETA,
        `pausa: se guarda el segundo ${datos.currentPlaybackTime} del capítulo ` +
          `(la página iba a guardar ${t}, contando anuncios)`,
      );
      return JSON.stringify(pedido);
    } catch (e) {
      return cuerpo;
    }
  }

  function sinAnuncioDePausa(dato) {
    try {
      const esTexto = typeof dato === 'string';
      const ajustes = esTexto ? JSON.parse(dato) : dato;
      const pausa = ajustes.adnPlacement.player;
      if (pausa.isEnable) console.log(ETIQUETA, 'anuncio de pausa apagado');
      pausa.isEnable = false;
      return esTexto ? JSON.stringify(ajustes) : ajustes;
    } catch (e) {
      return dato; // aún no llega completo, o cambió de forma
    }
  }

  function guardarCortes(datos, sesion) {
    if (sesion !== sesionDeCortes) {
      cortes = []; // nada de cortes de otro episodio
      sesionDeCortes = sesion;
    }
    for (const corte of (datos && datos.avails) || []) {
      if (!(corte.durationInSeconds > 0)) continue; // hueco sin anuncios
      const ini = corte.startTimeInSeconds;
      const fin = ini + corte.durationInSeconds;
      const previo = cortes.find((c) => Math.abs(c.ini - ini) < 1);
      if (previo) previo.fin = Math.max(previo.fin, fin); // el corte creció
      else cortes.push({ ini, fin });
    }
    const lista = cortes.map((c) => `${Math.round(c.ini)}-${Math.round(c.fin)}`).join(', ');
    anotarVisita({ cortes: lista });
    marcaVisita('cortes');
    console.log(ETIQUETA, `${cortes.length} cortes detectados: ${lista}`);
  }

  const enPaginaDelReproductor = () => location.pathname.includes('/player');

  // Evita tocar otros videos de la página (avances, tráileres).
  const esElReproductor = (video) =>
    video.id.startsWith('bitmovinplayer') || !!video.closest('.bitmovinplayer-container');

  // Hasta qué segundo hay video descargado desde la posición actual.
  function descargadoHasta(video) {
    const { buffered, currentTime: t } = video;
    for (let i = 0; i < buffered.length; i++) {
      if (buffered.start(i) <= t + 0.5 && t < buffered.end(i)) return buffered.end(i);
    }
    return null;
  }

  // El reproductor de la página (Bitmovin). Se llega por el árbol de React y viene
  // envuelto en varias capas.
  function reproductorDe(video) {
    try {
      let nodo = video;
      let clave;
      while (nodo && !(clave = Object.keys(nodo).find((k) => k.startsWith('__reactFiber$')))) {
        nodo = nodo.parentElement;
      }
      for (let fibra = nodo && nodo[clave]; fibra; fibra = fibra.return) {
        let reproductor = fibra.memoizedProps?.value?.bitmovinPlayerRef?.current;
        if (!reproductor) continue;
        while (reproductor.player) reproductor = reproductor.player;
        return reproductor;
      }
    } catch (e) {
      // La página cambió por dentro.
    }
    return null;
  }

  // Qué dijo el reproductor cuando no sirvió para pedirle el salto.
  function motivoSinControl(video, corte) {
    try {
      const control = reproductorDe(video);
      return {
        ini: corte.ini,
        t: Math.round(video.currentTime * 10) / 10,
        reloj: control && Math.round((control.getCurrentTime() - video.currentTime) * 10) / 10,
        dura: control && Math.round(control.getDuration()),
      };
    } catch (e) {
      return { ini: corte.ini };
    }
  }

  // El mismo control que usa la página para omitir anuncios, si sirve para este corte.
  // Sin él se sigue por tramos.
  function controlDe(video, corte) {
    try {
      const control = reproductorDe(video);
      const sirve =
        control &&
        Math.abs(control.getCurrentTime() - video.currentTime) < 2 && // mismo reloj
        corte.fin + 1 < control.getDuration(); // el corte del final se deja correr
      return sirve ? control : null;
    } catch (e) {
      return null;
    }
  }

  // ── Idioma ───────────────────────────────────────────────────────────────
  // La página pone tu idioma cuando el reproductor arranca, y en ese momento suele
  // sonar un anuncio, que viene marcado en inglés: el capítulo sigue en inglés. Por
  // eso, cada vez que cambian las pistas (empieza el capítulo o se vuelve de un
  // anuncio) se pone el español latino. Pasado ese momento, un cambio a mano se respeta.

  // De las pistas en español, la latina antes que la de España.
  function espanol(pistas) {
    const nota = (p) => {
      if (!/^(es|spa)\b/i.test(p.lang || '') && !/espa[ñn]ol/i.test(p.label || '')) return 0;
      const nombre = `${p.lang} ${p.label}`;
      if (/latin|es-(419|mx|us|pe|la)/i.test(nombre)) return 3;
      return /españa|castellano|es-es/i.test(nombre) ? 1 : 2;
    };
    const mejor = [...pistas].sort((a, b) => nota(b) - nota(a))[0];
    return mejor && nota(mejor) ? mejor : null;
  }

  function cuidarIdioma(video) {
    if (!enPaginaDelReproductor() || !esElReproductor(video)) return;
    try {
      const reproductor = reproductorDe(video);
      const pistas = reproductor?.getAvailableAudio() || [];
      if (!pistas.length) return;
      const firma = pistas.map((p) => `${p.id} ${p.lang}`).join();
      const ahora = performance.now();
      if (firma !== pistasVistas) {
        pistasVistas = firma;
        insistirHasta = ahora + IDIOMA_PLAZO_MS;
      }
      if (ahora > insistirHasta) return;
      const pista = espanol(pistas);
      if (!pista || reproductor.getAudio()?.id === pista.id) return;
      reproductor.setAudio(pista.id);
      console.log(ETIQUETA, `audio puesto en ${pista.label || pista.lang}`);
    } catch (e) {
      // Sin acceso al reproductor se queda el idioma que haya.
    }
  }

  // ¿Empieza (o está por empezar) un corte? Entonces se salta.
  // veniaDe: por dónde iba el video justo antes.
  function revisar(video, veniaDe) {
    if (salto || !enPaginaDelReproductor() || !esElReproductor(video)) return;
    const t = video.currentTime;
    const corte = cortes.find((c) => t >= c.ini - anticipo() && t < c.fin - 0.3);
    if (!corte || descargadoHasta(video) === null) return;

    // El control solo se usa al llegar a un corte del medio viendo el capítulo,
    // justo antes o recién empezado (a veces el aviso llega un pelo tarde).
    // En el arranque (donde la página puede estar moviéndose sola) y cuando se
    // aparece dentro de un corte, se salta como siempre.
    const llegando =
      corte.ini > DESDE_CONTROL_S &&
      (t < corte.ini - 0.05 ||
        (t < corte.ini + 1.5 && veniaDe > corte.ini - 30 && veniaDe < corte.ini + 1.5));
    const control = llegando && controlSirve ? controlDe(video, corte) : null;
    if (!control && t < corte.ini - 0.1) {
      // Sin control, se espera a que empiece. Se anota por qué no estaba, para afinar.
      if (llegando && controlSirve) negativa = motivoSinControl(video, corte);
      return;
    }

    const ahora = performance.now();
    salto = {
      video,
      corte,
      control,
      de: t,
      veniaDe,
      antes: negativa && negativa.ini === corte.ini ? negativa : undefined,
      pedido: 0, // cuándo se le pidió saltar al reproductor
      desde: ahora,
      ultimoBrinco: ahora,
      mudo: video.muted,
      opacidad: video.style.opacity,
      tapado: false,
      brincos: 0,
    };
    abrirRegistro(t, control);
    // Con el control la imagen se deja hasta que el reproductor se mueva: mientras tarda en
    // obedecer sigue el capítulo, y al moverse queda quieto el último cuadro.
    if (!control) tapar();
    avisar('Saltando anuncios…');
    // Con el control se mira muy seguido, para tapar antes de que asome un anuncio.
    salto.reloj = setInterval(avanzar, control ? 30 : 200);
    if (control) pedirSalto(control, corte.fin + 0.1);
  }

  function pedirSalto(control, destino) {
    salto.pedido = performance.now();
    salto.destino = destino;
    miDestino = destino;
    marcaSalto('pide', r1(destino));
    try {
      if (control.seek(destino, 'ad-skip') !== false) {
        marcaSalto('seekDevuelto');
        return;
      }
    } catch (e) {
      // Se sigue por tramos.
    }
    salto.rechazado = true;
    marcaSalto('rechazado');
    salto.control = null;
    tapar();
  }

  // Se repite hasta que se vea lo que sigue al corte.
  function avanzar() {
    const { video, corte, control, desde, ultimoBrinco } = salto;
    const ahora = performance.now();
    const tarde = ahora - desde > PACIENCIA_MS;
    // Otro capítulo u otra página.
    if (!video.isConnected || !enPaginaDelReproductor() || !cortes.includes(corte)) {
      return terminar(false);
    }
    const t = video.currentTime;
    const pasado = t >= corte.fin - 0.3;
    if (pasado) marcaUnaVez('pasado', r1(t));
    // Tras un salto del reproductor, se destapa recién cuando ya hay imagen.
    const hayImagen = !salto.pedido || video.readyState >= 3 || video.ended;
    if (pasado && (hayImagen || tarde)) return terminar(true);

    // ¿Lo que se está viendo es anuncio? (Mientras se mueve queda un cuadro del capítulo.)
    const aLaVista = !video.seeking && t >= corte.ini - 0.05 && t < corte.fin - 0.3;
    if (tarde) {
      marcaUnaVez('paciencia');
      salto.rendido = true;
      destapar();
    } else if (!salto.rendido && (salto.tapado || aLaVista)) tapar();

    const hasta = descargadoHasta(video);
    if (pasado || video.seeking || hasta === null) return; // esperando datos
    if (t < corte.ini - 2) return terminar(false); // se movió a otra parte
    if (t < corte.ini - 0.1 || ahora - desde < MARGEN_MS) return;
    if (control) {
      if (ahora - salto.pedido < ESPERA_CONTROL_MS) return;
      salto.control = null; // no hizo caso: se sigue por tramos
      salto.sinRespuesta = true;
      marcaSalto('sinRespuesta');
      tapar();
    }

    const meta = corte.fin + 0.1;
    const alcanza = video.duration >= meta; // ¿se puede ir directo al final?
    const destino = alcanza ? meta : hasta - 0.2;
    const avance = destino - t;
    // No brincar por cada pedacito que llega: se junta un tramo que valga la pena.
    const conviene =
      alcanza || hasta >= corte.fin - 0.3 || avance >= 8 || ahora - ultimoBrinco >= 1500;
    if (avance > 0.5 && conviene) {
      // Si hubo que brincar tras pedirle el salto, no se le vuelve a pedir.
      if (salto.pedido) controlSirve = false;
      miDestino = destino;
      video.currentTime = destino;
      salto.ultimoBrinco = ahora;
      salto.brincos++;
      anotarBrinco(destino, avance, alcanza);
    }
  }

  function tapar() {
    salto.tapado = true;
    if (!salto.tapadoEn) {
      salto.tapadoEn = performance.now();
      marcaSalto('tapa');
    }
    salto.video.muted = true;
    salto.video.style.opacity = '0';
  }

  function destapar() {
    if (!salto.tapado) return;
    salto.tapado = false;
    salto.video.muted = salto.mudo;
    salto.video.style.opacity = salto.opacidad;
    anotarRevelado();
  }

  function terminar(saltado) {
    const { video, corte, de, desde, brincos, pedido, reloj } = salto;
    clearInterval(reloj);
    cuidarIdioma(video); // antes de devolver el sonido
    destapar();
    const medidas = cerrarRegistro(saltado) || ''; // antes de soltar el salto
    salto = null;

    const largo = Math.round(corte.fin - corte.ini);
    const tardo = ((performance.now() - desde) / 1000).toFixed(1);
    const como = brincos ? ` (${brincos} brinco(s))` : pedido ? ' (de un golpe)' : '';
    if (saltado) avisar(`Corte saltado (${largo} s)`, 2500);
    else avisar('');
    console.log(
      ETIQUETA,
      `corte en el segundo ${Math.round(corte.ini)} (${largo} s): ` +
        `${saltado ? 'saltado' : 'interrumpido'} tras ${tardo} s${como}, ` +
        `del segundo ${Math.round(de)} al ${Math.round(video.currentTime)}${medidas}`,
    );
  }

  const aviso = document.createElement('div');
  aviso.style.cssText =
    'position:fixed;top:16px;right:16px;z-index:2147483647;pointer-events:none;' +
    'background:rgba(0,0,0,.75);color:#fff;font:600 14px sans-serif;' +
    'padding:8px 12px;border-radius:8px';
  let relojAviso;

  // Texto vacío = quitar el aviso. Sin duración = se queda hasta el siguiente.
  function avisar(texto, duracion) {
    clearTimeout(relojAviso);
    if (!texto) return aviso.remove();
    aviso.textContent = `⏭ ${texto}`;
    (document.fullscreenElement || document.body).appendChild(aviso);
    if (duracion) relojAviso = setTimeout(() => aviso.remove(), duracion);
  }

  // Para saber quién movió el video cuando pasa algo raro: se anotan los
  // adelantos grandes que no pidió la extensión.
  function anotarAdelanto(video) {
    const t = video.currentTime;
    if (!esElReproductor(video) || t - ultimaPos < 30 || Math.abs(t - miDestino) < 2) return;
    console.log(
      ETIQUETA,
      `el video pasó del segundo ${Math.round(ultimaPos)} al ${Math.round(t)} ` +
        'sin que lo pidiera la extensión',
    );
  }

  for (const evento of ['timeupdate', 'playing', 'seeked', 'seeking', 'pause']) {
    document.addEventListener(
      evento,
      (e) => {
        const video = e.target;
        if (!(video instanceof HTMLVideoElement)) return;
        if (evento === 'pause') {
          if (esElReproductor(video)) posAlPausar = video.currentTime;
          return;
        }
        if (evento === 'seeking') {
          // El reproductor empieza a moverse: se anota cuánto tardó en obedecer. Solo cuenta
          // el movimiento hacia donde se le pidió, no los que hace por su cuenta.
          const esElPedido = salto && Math.abs(video.currentTime - salto.destino) < 2;
          if (esElPedido && !salto.movido && video === salto.video) {
            salto.movido = performance.now();
            aprender((salto.movido - salto.pedido) / 1000);
          }
          return anotarAdelanto(video);
        }
        const veniaDe = ultimaPos;
        // Al pasar de un tramo a otro el reproductor a veces recarga el video y por un instante
        // marca el segundo 0: eso no cuenta como «por dónde iba».
        if (esElReproductor(video) && !video.seeking && video.currentTime > 1) {
          ultimaPos = video.currentTime;
        }
        cuidarIdioma(video);
        revisar(video, veniaDe);
      },
      true,
    );
  }

  // ── Registro de tiempos ──────────────────────────────────────────────────
  // Para afinar la extensión con datos y no a ojo: de cada salto se anota cuánto
  // tardó en volver a verse el video y en qué momento pasó cada cosa. Queda
  // guardado en este navegador (en el almacenamiento de la página) y no se envía
  // a ninguna parte. Desde la consola de la página:
  //   chauJuguetes.resumen()  lo último anotado, en texto corto
  //   chauJuguetes.bajar()    baja todo a un archivo .json
  //   chauJuguetes.borrar()   empieza de cero
  const VERSION = '1.8';
  const CLAVE_REGISTRO = 'chauJuguetes.registro';
  const MAX_REGISTROS = 300;
  const MAX_MARCAS = 80;          // por salto
  const MIRAR_DESPUES_MS = 8000;  // tras un corte, cuánto se vigila si el video vuelve a detenerse
  const r0 = Math.round;
  const r1 = (n) => Math.round(n * 10) / 10;
  let guardados = [];
  let visita = null;              // la apertura del episodio en curso
  let vigilando = null;           // el último corte saltado, mientras se miran sus secuelas
  let pendiente = 0;              // escritura al almacenamiento que está por hacerse
  let sucio = false;              // hay anotaciones que aún no se escribieron
  let avisado = false;

  try {
    const previos = JSON.parse(localStorage.getItem(CLAVE_REGISTRO));
    if (Array.isArray(previos)) guardados = previos;
  } catch (e) {
    // Sin acceso al almacenamiento: se anota solo mientras la página siga abierta.
  }

  // El registro nunca debe estorbar al salto: si algo falla, se ignora.
  const sinFallar = (f) => (...a) => {
    try {
      return f(...a);
    } catch (e) {
      return undefined;
    }
  };

  // Se escribe de a ratos para no detener el video con cada anotación, y solo si
  // esta página anotó algo: otra pestaña de Mercado Play podría tener un registro
  // más nuevo que el que esta cargó al abrirse.
  const guardarYa = sinFallar(() => {
    clearTimeout(pendiente);
    pendiente = 0;
    if (!sucio) return;
    sucio = false;
    if (guardados.length > MAX_REGISTROS) guardados.splice(0, guardados.length - MAX_REGISTROS);
    localStorage.setItem(CLAVE_REGISTRO, JSON.stringify(guardados));
  });

  const guardar = () => {
    if (!REGISTRAR) return;
    sucio = true;
    if (!pendiente) pendiente = setTimeout(guardarYa, 1000);
  };

  addEventListener('pagehide', guardarYa);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) guardarYa();
  });

  // Cada vez que la página pide un episodio empieza una apertura nueva.
  const nuevaVisita = sinFallar(() => {
    if (!REGISTRAR) return;
    cerrarVigilancia();
    visita = null;
    if (!enPaginaDelReproductor()) return;
    const red = navigator.connection;
    visita = {
      k: 'visita',
      id: Date.now().toString(36),
      ts: Date.now(),
      v: VERSION,
      ruta: location.pathname,
      base: r0(performance.now()), // cuánto llevaba abierta la página al pedir el episodio
      red: red ? { tipo: red.effectiveType, bajada: red.downlink, rtt: red.rtt } : undefined,
      m: {}, // ms desde ese pedido hasta cada cosa que pasó (solo la primera vez)
    };
    guardados.push(visita);
    guardar();
    if (!avisado) {
      avisado = true;
      console.log(ETIQUETA, 'anotando los tiempos de cada salto: chauJuguetes.resumen()');
    }
  });

  const anotarVisita = sinFallar((campos) => {
    if (!visita) return;
    Object.assign(visita, campos);
    guardar();
  });

  const marcaVisita = sinFallar((nombre) => {
    if (!visita || visita.m[nombre] !== undefined) return;
    visita.m[nombre] = r0(performance.now() - visita.base);
    guardar();
  });

  // Línea de tiempo del salto: cuántos ms después de detectarlo pasó cada cosa.
  const marcaSalto = sinFallar((nombre, dato) => {
    if (!salto || !salto.linea || salto.linea.length >= MAX_MARCAS) return;
    const marca = [r0(performance.now() - salto.desde), nombre];
    if (dato !== undefined) marca.push(dato);
    salto.linea.push(marca);
  });

  const marcaUnaVez = sinFallar((nombre, dato) => {
    if (salto && salto.linea && !salto.linea.some((m) => m[1] === nombre)) marcaSalto(nombre, dato);
  });

  // Al empezar un salto: cómo estaba todo y, si no se usó el control, por qué.
  const abrirRegistro = sinFallar((t, control) => {
    if (!REGISTRAR) return;
    cerrarVigilancia();
    const { video, corte } = salto;
    const hasta = descargadoHasta(video);
    salto.linea = [];
    salto.resAntes = video.videoWidth;
    salto.bufAntes = hasta === null ? null : r1(hasta - t); // segundos ya descargados por delante
    salto.cubreFin = hasta !== null && hasta >= corte.fin;
    salto.faltaba = r1(corte.ini - t); // segundos que faltaban para el corte (negativo: ya había empezado)
    if (!control) {
      // 'tarde' = el control estaba, pero se llegó cuando ya no daba tiempo de usarlo.
      if (corte.ini <= DESDE_CONTROL_S) salto.motivo = 'temprano';
      else if (!controlSirve) salto.motivo = 'apagado';
      else salto.motivo = controlDe(video, corte) ? 'tarde' : 'sinControl';
    }
    marcaSalto('detecta', r1(t));
    marcaVisita('salto1');
  });

  const anotarBrinco = sinFallar((destino, avance, alcanza) => {
    if (!salto.primerBrinco) salto.primerBrinco = performance.now();
    marcaSalto('brinco', [r1(destino), r1(avance), alcanza ? 1 : 0]);
  });

  const anotarRevelado = sinFallar(() => {
    salto.reveladoEn = performance.now();
    salto.resRevela = salto.video.videoWidth;
    marcaSalto('revela');
  });

  // Al terminar el salto: se arma el registro, se guarda y se devuelve un texto
  // corto para la consola.
  const cerrarRegistro = sinFallar((saltado) => {
    if (!REGISTRAR) return '';
    const s = salto;
    const ahora = performance.now();
    const primero = s.pedido || s.primerBrinco || 0; // cuándo se movió el video por primera vez
    const negro = s.tapadoEn ? (s.reveladoEn || ahora) - s.tapadoEn : 0;
    // Si no se tapó, lo que se notó fue el cuadro quieto mientras se movía.
    const quieto = !s.tapadoEn && s.movido ? (s.imagen || ahora) - s.movido : 0;
    const desdePedir = (t) => (t ? r0(t - (primero || s.desde)) : null);
    marcaSalto('fin', saltado ? 'ok' : 'interrumpido');
    const registro = {
      k: 'salto',
      visita: visita ? visita.id : undefined,
      ts: Date.now(),
      v: VERSION,
      tipo: s.corte.ini <= 1 ? 'inicio' : 'medio',
      ini: r0(s.corte.ini),
      fin: r0(s.corte.fin),
      dur: r0(s.corte.fin - s.corte.ini),
      via: s.pedido ? (s.brincos ? 'control>tramos' : 'control') : 'tramos',
      sinControl: s.rechazado ? 'rechazado' : s.sinRespuesta ? 'sinRespuesta' : s.motivo,
      ok: saltado,
      brincos: s.brincos,
      de: r1(s.de),
      a: r1(s.video.currentTime),
      ms: {
        negro: r0(negro), // lo que estuvo tapado: la pantalla negra que se ve
        quieto: r0(quieto), // sin taparse: cuánto quedó la imagen detenida
        total: r0(ahora - s.desde),
        hastaPedir: primero ? r0(primero - s.desde) : null, // de detectarlo a mover el video
        imagen: desdePedir(s.imagen), // de mover el video a poder mostrar un cuadro del capítulo
        fluye: desdePedir(s.fluye), // de mover el video a que siga reproduciendo con normalidad
      },
      faltaba: s.faltaba, // segundos que faltaban para el corte al detectarlo
      veniaDe: r1(s.veniaDe), // por dónde iba el video justo antes
      antes: s.antes, // si antes de llegar el control no servía, por qué
      buf: { antes: s.bufAntes, cubreFin: s.cubreFin },
      res: { antes: s.resAntes, revela: s.resRevela },
      linea: s.linea || [],
    };
    guardados.push(registro);
    guardar();
    marcaVisita('fin1');
    if (saltado) vigilarDespues(registro, s, primero || s.desde);

    let texto = ` · en negro ${(negro / 1000).toFixed(1)} s`;
    if (quieto) texto += `, imagen quieta ${(quieto / 1000).toFixed(1)} s`;
    if (s.imagen) texto += `, con imagen ${seg(desdePedir(s.imagen))} s`;
    if (s.fluye) texto += `, fluyendo ${seg(desdePedir(s.fluye))} s`;
    if (s.imagen || s.fluye) texto += ' tras pedirlo';
    if (registro.tipo === 'medio' && registro.via !== 'control' && registro.sinControl) {
      texto += ` [sin control: ${registro.sinControl}]`;
    }
    return texto;
  });

  // Tras el corte se sigue mirando un rato: si el video vuelve a detenerse
  // esperando datos, eso también se siente como pausa.
  const vigilarDespues = sinFallar((registro, s, primero) => {
    cerrarVigilancia();
    // Si al quitar la tapa el video ya estaba detenido esperando datos, eso cuenta.
    const parado = s.video.readyState < 3 && !s.video.ended ? performance.now() : null;
    vigilando = {
      registro,
      video: s.video,
      fin: s.corte.fin,
      primero,
      esperas: parado === null ? 0 : 1,
      ms: 0,
      parado,
    };
    vigilando.reloj = setTimeout(cerrarVigilancia, MIRAR_DESPUES_MS);
  });

  const cerrarVigilancia = sinFallar(() => {
    const v = vigilando;
    if (!v) return;
    vigilando = null;
    clearTimeout(v.reloj);
    if (v.parado !== null) v.ms += performance.now() - v.parado;
    v.registro.post = { esperas: v.esperas, ms: r0(v.ms), res: v.video.videoWidth };
    guardar();
    if (v.ms >= 200) {
      console.log(
        ETIQUETA,
        `tras el corte del segundo ${v.registro.ini} el video se detuvo ${v.esperas} vez/veces ` +
          `(${(v.ms / 1000).toFixed(1)} s en total)`,
      );
    }
  });

  const observar = sinFallar((evento, video) => {
    if (!REGISTRAR || !(video instanceof HTMLVideoElement)) return;
    if (!enPaginaDelReproductor() || !esElReproductor(video)) return;
    if (['loadstart', 'loadeddata', 'canplay', 'playing'].includes(evento)) marcaVisita(evento);
    marcaSalto(evento, r1(video.currentTime));
    const ahora = performance.now();
    const reanuda = evento === 'seeked' || evento === 'canplay' || evento === 'playing';
    const s = salto;
    if (reanuda && s && s.linea && video === s.video && video.currentTime >= s.corte.fin - 0.3) {
      if (!s.imagen && video.readyState >= 2) {
        s.imagen = ahora; // ya se puede mostrar un cuadro de lo que sigue al corte
        marcaSalto('imagen', r1(video.currentTime));
        marcaVisita('imagen1');
      }
      if (!s.fluye && video.readyState >= 3) {
        s.fluye = ahora; // y ya puede seguir reproduciendo
        marcaSalto('fluye', r1(video.currentTime));
        marcaVisita('fluye1');
      }
    }
    const v = vigilando;
    if (!v) return;
    if (reanuda && video === v.video && video.currentTime >= v.fin - 0.3) {
      // Si al quitar la tapa aún no había imagen, o no fluía, se completa aquí.
      const ms = v.registro.ms;
      if (ms.imagen === null && video.readyState >= 2) {
        ms.imagen = r0(ahora - v.primero);
        v.registro.trasRevelar = true;
        marcaVisita('imagen1');
      }
      if (ms.fluye === null && video.readyState >= 3) {
        ms.fluye = r0(ahora - v.primero);
        v.registro.trasRevelar = true;
        marcaVisita('fluye1');
      }
    }
    if (evento === 'waiting' && v.parado === null) {
      v.parado = ahora;
      v.esperas++;
    } else if (evento === 'playing' && v.parado !== null) {
      v.ms += ahora - v.parado;
      v.parado = null;
    }
  });

  const EVENTOS_DE_VIDEO = [
    'loadstart', 'loadeddata', 'canplay', 'waiting', 'stalled', 'playing', 'seeking', 'seeked',
  ];
  for (const evento of EVENTOS_DE_VIDEO) {
    document.addEventListener(evento, (e) => observar(evento, e.target), true);
  }

  // Lo que se ve desde la consola.
  const hora = (ts) => new Date(ts).toLocaleTimeString('es-PE', { hour12: false });
  const seg = (ms) => (typeof ms === 'number' ? (ms / 1000).toFixed(1) : '—');

  function lineaDe(r) {
    const via = r.via + (r.sinControl ? ` [${r.sinControl}]` : '');
    let despues = '';
    if (r.post) {
      despues = r.post.esperas
        ? `, luego se detuvo ${r.post.esperas}x (${seg(r.post.ms)} s)`
        : ', luego sin paradas';
    }
    return (
      `${hora(r.ts)} ${r.tipo} seg ${r.ini} (${r.dur} s) ${via}: negro ${seg(r.ms.negro)} s, ` +
      (r.ms.quieto ? `quieta ${seg(r.ms.quieto)} s, ` : '') +
      `con imagen ${seg(r.ms.imagen)} s, fluye ${seg(r.ms.fluye)} s, ${r.brincos} brinco(s)${despues}` +
      (r.ok ? '' : ' · INTERRUMPIDO')
    );
  }

  function percentil(valores, p) {
    const orden = [...valores].sort((a, b) => a - b);
    return orden[Math.min(orden.length - 1, Math.floor(orden.length * p))];
  }

  function comoTexto(cuantos = 25) {
    const saltos = guardados.filter((r) => r.k === 'salto');
    const grupos = {};
    for (const r of saltos) {
      const clave = `${r.tipo} / ${r.via}`;
      (grupos[clave] = grupos[clave] || []).push(r.ms.negro);
    }
    const aperturas = guardados.filter((r) => r.k === 'visita').slice(-3);
    return [
      `${ETIQUETA} v${VERSION}: ${saltos.length} saltos anotados, estos son los últimos ${cuantos}`,
      ...aperturas.map(
        (v) =>
          `apertura ${hora(v.ts)}, ms desde que se pidió el episodio: ${JSON.stringify(v.m)}` +
          (v.modoServidor ? ' · la página sospechó de un bloqueador' : ''),
      ),
      ...saltos.slice(-cuantos).map(lineaDe),
      ...Object.entries(grupos).map(
        ([clave, v]) =>
          `${clave}: ${v.length} salto(s), en negro lo típico ${seg(percentil(v, 0.5))} s, ` +
          `lo peor ${seg(Math.max(...v))} s`,
      ),
    ].join('\n');
  }

  function bajar() {
    const ahora = new Date();
    const dos = (n) => String(n).padStart(2, '0');
    const sello =
      `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}-` +
      `${dos(ahora.getHours())}${dos(ahora.getMinutes())}`;
    const nombre = `chau-juguetes-registro-${sello}.json`;
    const contenido = JSON.stringify({
      version: VERSION,
      exportado: ahora.toISOString(),
      navegador: navigator.userAgent,
      registros: guardados,
    });
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([contenido], { type: 'application/json' }));
    enlace.download = nombre;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 10000);
    return `${guardados.length} registros → ${nombre} (en la carpeta de descargas)`;
  }

  function borrar() {
    guardados.length = 0;
    visita = null;
    sucio = true;
    guardarYa();
    return 'registro borrado';
  }

  Object.defineProperty(window, 'chauJuguetes', {
    configurable: true,
    value: {
      resumen: (cuantos) => console.log(comoTexto(cuantos)),
      texto: comoTexto,
      bajar,
      borrar,
      datos: () => guardados,
    },
  });
})();
