// Solo para la app de la tele: moverse por la web con las flechas del control, como en una app
// de tele. Un marco señala una tarjeta o un botón, las flechas saltan al vecino y OK lo activa.
// En el capítulo no se mete: ahí mandan los controles de siempre.
//
// La app llama a chauFlechas.tecla('arriba' | 'abajo' | 'izquierda' | 'derecha' | 'ok' | 'atras')
// y según la respuesta actúa: 'hecho' (ya está), 'libre' (que la tecla haga lo de siempre) o
// { x, y } (tocar ahí, en fracciones del ancho y del alto de la pantalla).
(() => {
  'use strict';

  const TODOS =
    'a[href], button, input, select, textarea, [tabindex], ' +
    '[role="button"], [role="tab"], [role="option"], [role="menuitem"]';
  // En pestañas y listas el teclado solo llega a una opción; con el control valen todas.
  const DE_GRUPO = '[role="tab"], [role="option"], [role="menuitem"]';
  const VENTANAS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';
  const PROPIOS = 'a[href], button, input, select, textarea, [role]';

  // Por cada página, qué se abrió: al volver con Atrás el marco regresa ahí. Abrir un título
  // puede recargar la web entera, así que se guarda en la pestaña.
  const CLAVE = 'chauFlechas';
  const recordados = () => {
    try {
      return JSON.parse(sessionStorage.getItem(CLAVE)) || {};
    } catch (e) {
      return {};
    }
  };
  function recordar(ruta, { href, x, y }) {
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify({ ...recordados(), [ruta]: { href, x, y } }));
    } catch (e) {
      // Sin almacenamiento, al volver se marca desde el principio.
    }
  }

  let actual = null;        // lo que está marcado
  let toque = new Map();    // lo que se toca cuando lo marcado lleva un botón encima
  let pagina = location.pathname;
  let desdeQue = Date.now(); // cuándo se llegó a la página
  let escondido = false;    // el usuario está usando el puntero
  let volviendo = false;    // se llegó con Atrás
  // La última posición de lo marcado, por si la página lo redibuja.
  let dondeEstaba =
    performance.getEntriesByType('navigation')[0]?.type === 'back_forward'
      ? recordados()[pagina] || null
      : null;

  const centroX = (r) => r.left + r.width / 2;
  const centroY = (r) => r.top + r.height / 2;
  const area = (r) => r.width * r.height;

  const seVe = (e) =>
    e.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
      checkOpacity: true,
      checkVisibilityCSS: true,
    });

  // La ventana que está por encima de todo, si la hay (la edad, la lista de temporadas…).
  function ventana() {
    const abiertas = [...document.querySelectorAll(VENTANAS)].filter(
      (v) => v.getBoundingClientRect().width > 40 && seVe(v) && v.querySelector(TODOS),
    );
    return abiertas[abiertas.length - 1] || null;
  }

  const seDesplaza = (p) =>
    p.scrollWidth > p.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(p).overflowX);

  // La fila que se desplaza de costado y contiene al elemento, si la hay.
  function fila(e) {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (seDesplaza(p)) return p;
    }
    return null;
  }

  // ¿Está fuera de la vista y no hay cómo traerlo desplazando? (diapositivas sin mostrar)
  function recortado(e, r) {
    const x = centroX(r);
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (seDesplaza(p)) return false;
      if (!/hidden|clip/.test(getComputedStyle(p).overflowX)) continue;
      const c = p.getBoundingClientRect();
      if (x < c.left || x > c.right) return true;
    }
    return x < 0 || x > innerWidth;
  }

  // ¿Se queda quieto en la pantalla aunque se desplace? El aviso de cookies va fijo ('fixed');
  // el menú de arriba se queda pegado ('sticky').
  function quieto(e, modos) {
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      if (modos.includes(getComputedStyle(p).position)) return true;
    }
    return false;
  }
  const flota = (e) => quieto(e, ['fixed']);
  const pegado = (e) => quieto(e, ['fixed', 'sticky']);

  function sirve(e) {
    if (e.disabled || (e.tabIndex < 0 && !e.matches(DE_GRUPO))) return false;
    // Los enlaces del pie (empleo, términos…) no sirven en la tele y quedan bajo el aviso.
    if (e.closest('[aria-hidden="true"], [inert], footer')) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 10 || r.height < 10 || !seVe(e) || recortado(e, r)) return false;
    // Un contenedor grande que solo se puede enfocar no es un botón.
    if (!e.matches(PROPIOS) && area(r) > innerWidth * innerHeight * 0.25) return false;
    // Las flechas de los carruseles sobran: las tarjetas se recorren con el control.
    const nombre = (e.getAttribute('aria-label') || e.textContent).trim();
    return !(e.tagName === 'BUTTON' && r.height > 100 && /^(anterior|siguiente)$/i.test(nombre));
  }

  // Todo lo que se puede marcar ahora. Si un botón cubre parte de un enlace (la miniatura de un
  // episodio), cuentan como uno solo: se marca el enlace y se toca el botón.
  function candidatos() {
    const lista = [...(ventana() || document.body).querySelectorAll(TODOS)].filter(sirve);
    const cajas = lista.map((e) => e.getBoundingClientRect());
    const sobran = new Set();
    toque = new Map();
    lista.forEach((enlace, i) => {
      if (enlace.tagName !== 'A') return;
      const g = cajas[i];
      lista.forEach((otro, j) => {
        if (otro.tagName !== 'BUTTON' || sobran.has(otro)) return;
        const c = cajas[j];
        const dentro =
          c.left >= g.left - 2 && c.right <= g.right + 2 &&
          c.top >= g.top - 2 && c.bottom <= g.bottom + 2;
        if (!dentro || area(c) < area(g) * 0.3) return;
        toque.set(enlace, otro);
        sobran.add(otro);
      });
    });
    return lista.filter((e) => !sobran.has(e));
  }

  // Lo primero que se marca al llegar a una página o al abrirse una ventana.
  function inicial(lista) {
    if (ventana()) return lista.find((e) => e.getAttribute('aria-selected') === 'true') || lista[0];
    const aLaVista = lista.filter((e) => {
      const r = e.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
    return (
      aLaVista.find((e) => e.matches('a[href*="/player"]')) || // «Ver gratis»
      aLaVista.find((e) => e.matches('a[href*="/ver/"]')) ||
      aLaVista.find((e) => !e.closest('header, nav') && !flota(e)) ||
      lista[0] ||
      null
    );
  }

  const lejos = (e, antes) => {
    const r = e.getBoundingClientRect();
    return Math.abs(r.left - antes.x) + Math.abs(r.top + scrollY - antes.y);
  };
  const elMasCerca = (lista, antes) =>
    lista.reduce((a, b) => (lejos(b, antes) < lejos(a, antes) ? b : a), lista[0]);

  // Si lo marcado se redibujó, el que ocupa su lugar y lleva al mismo sitio.
  function parecido(lista, antes) {
    const mismos = antes && antes.href ? lista.filter((e) => e.getAttribute('href') === antes.href) : [];
    return mismos.length ? elMasCerca(mismos, antes) : null;
  }

  // El vecino en esa dirección, o null.
  function vecino(desde, direccion, lista) {
    const c = desde.getBoundingClientRect();
    const horizontal = direccion === 'izquierda' || direccion === 'derecha';
    const signo = direccion === 'izquierda' || direccion === 'arriba' ? -1 : 1;
    let opciones = [];
    for (const e of lista) {
      if (e === desde) continue;
      const r = e.getBoundingClientRect();
      if (horizontal) {
        if (signo * (centroX(r) - centroX(c)) <= 0) continue;
        const cruce = Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top);
        if (cruce < Math.min(r.height, c.height) * 0.5) continue; // es de otra fila
        const hueco = Math.max(0, signo > 0 ? r.left - c.right : c.left - r.right);
        opciones.push({ e, r, hueco, lado: Math.abs(centroX(r) - centroX(c)) });
      } else {
        // Tiene que estar claramente arriba o abajo, no al costado.
        if (signo > 0 ? r.top < c.top + c.height * 0.6 : r.bottom > c.bottom - c.height * 0.6) continue;
        const hueco = Math.max(0, signo > 0 ? r.top - c.bottom : c.top - r.bottom);
        const aparte = Math.max(0, r.left - c.right, c.left - r.right);
        opciones.push({ e, r, hueco, lado: aparte * 4 + Math.abs(centroX(r) - centroX(c)) });
      }
    }
    if (!opciones.length) return null;
    if (horizontal) return opciones.sort((a, b) => a.hueco - b.hueco || a.lado - b.lado)[0].e;

    // Ya bajando por las filas, ni el menú pegado arriba ni el aviso de abajo se meten en el
    // medio: se llega a ellos cuando no queda nada más en esa dirección.
    if (scrollY > 40 && !pegado(desde)) {
      const sueltos = opciones.filter((o) => !pegado(o.e));
      if (sueltos.length) opciones = sueltos;
    }
    // Arriba y abajo: primero la fila más cercana y, dentro de ella, lo más alineado.
    const cerca = opciones.reduce((a, b) =>
      b.hueco < a.hueco || (b.hueco === a.hueco && b.lado < a.lado) ? b : a,
    );
    const franja = opciones.filter((o) => {
      const cruce = Math.min(o.r.bottom, cerca.r.bottom) - Math.max(o.r.top, cerca.r.top);
      return cruce > Math.min(o.r.height, cerca.r.height) * 0.5;
    });
    return franja.reduce((a, b) => (b.lado < a.lado ? b : a), cerca).e;
  }

  const marco = document.createElement('div');
  marco.id = 'chau-marco';
  marco.style.cssText =
    'position:fixed;z-index:2147483646;pointer-events:none;box-sizing:border-box;display:none;' +
    'border:3px solid #fff;border-radius:10px;' +
    'box-shadow:0 0 0 3px #3483fa,0 0 14px 5px rgba(0,0,0,.6)';

  function pintar() {
    if (escondido || !actual || !actual.isConnected || enCapitulo()) {
      marco.style.display = 'none';
      return;
    }
    const r = actual.getBoundingClientRect();
    if (!marco.isConnected) document.documentElement.appendChild(marco);
    marco.style.display = 'block';
    marco.style.left = `${r.left - 4}px`;
    marco.style.top = `${r.top - 4}px`;
    marco.style.width = `${r.width + 8}px`;
    marco.style.height = `${r.height + 8}px`;
  }

  // Deja lo marcado cómodo en la pantalla.
  function asomar(e) {
    if (ventana()) {
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    const r = e.getBoundingClientRect();
    const f = fila(e);
    if (f) {
      const c = f.getBoundingClientRect();
      const margen = 70; // en las puntas asoma un poco la tarjeta siguiente
      if (r.left < c.left + margen) f.scrollBy({ left: r.left - c.left - margen, behavior: 'smooth' });
      else if (r.right > c.right - margen) {
        f.scrollBy({ left: r.right - c.right + margen, behavior: 'smooth' });
      }
    }
    if (flota(e)) return;
    // Ni bajo el menú de arriba ni bajo el aviso de abajo.
    if (r.top < 100 || r.bottom > innerHeight * 0.85) {
      scrollBy({ top: centroY(r) - innerHeight / 2, behavior: 'smooth' });
    }
  }

  function marcar(e, sinMover) {
    if (!e) return false;
    actual = e;
    // Lo marcado dentro de una ventana no cuenta: al cerrarla se vuelve a lo de antes.
    if (!ventana()) dondeEstaba = lugarDe(e);
    if (!sinMover) asomar(e);
    pintar();
    return true;
  }

  function lugarDe(e) {
    const r = e.getBoundingClientRect();
    return { href: e.getAttribute('href'), x: r.left, y: r.top + scrollY, e };
  }

  // Qué marcar cuando lo marcado ya no está: lo de antes, lo que lleve al mismo sitio o lo
  // que haya quedado en su lugar.
  function relevo(lista) {
    if (ventana()) return inicial(lista);
    if (dondeEstaba && lista.includes(dondeEstaba.e)) return dondeEstaba.e;
    return parecido(lista, dondeEstaba) || (dondeEstaba ? elMasCerca(lista, dondeEstaba) : inicial(lista));
  }

  function mover(direccion) {
    const lista = candidatos();
    if (!lista.length) return 'libre';
    // La primera pulsación solo muestra dónde está el marco.
    if (!lista.includes(actual)) {
      marcar(relevo(lista));
      return 'hecho';
    }
    const otro = vecino(actual, direccion, lista);
    if (otro) marcar(otro);
    // Sin vecino, se desplaza la página: las filas de abajo se cargan al acercarse.
    else if (direccion === 'abajo') scrollBy({ top: innerHeight * 0.6, behavior: 'smooth' });
    else if (direccion === 'arriba') scrollBy({ top: -innerHeight * 0.6, behavior: 'smooth' });
    return 'hecho';
  }

  function aceptar() {
    const lista = candidatos();
    if (!lista.length) return 'libre';
    if (!lista.includes(actual)) {
      marcar(relevo(lista));
      return 'hecho';
    }
    // Al volver a esta página con Atrás, el marco regresa aquí.
    if (!ventana()) recordar(pagina, lugarDe(actual));
    const blanco = toque.get(actual) || actual;
    const r = blanco.getBoundingClientRect();
    const encima = document.elementFromPoint(centroX(r), centroY(r));
    // Con un toque de verdad (así se abre el teclado en una caja de texto); tapado, con click().
    if (encima && blanco.contains(encima)) {
      return { x: centroX(r) / innerWidth, y: centroY(r) / innerHeight };
    }
    blanco.click();
    return 'hecho';
  }

  // Atrás cierra una lista abierta antes que salir de la página.
  function atras() {
    const v = ventana();
    if (!v || !v.querySelector('[role="listbox"], [role="menu"]')) return 'libre';
    const donde = v.contains(document.activeElement) ? document.activeElement : v;
    donde.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }),
    );
    return 'hecho';
  }

  function enCapitulo() {
    return location.pathname.endsWith('/player') && !ventana();
  }

  // La página cambia sola (carga filas, gira la portada, navega sin recargar): se le sigue.
  function vigilar() {
    if (!document.body) return;
    if (location.pathname !== pagina) {
      pagina = location.pathname;
      desdeQue = Date.now();
      actual = null;
      dondeEstaba = volviendo ? recordados()[pagina] || null : null;
      volviendo = false;
    }
    if (enCapitulo()) return pintar();
    const v = ventana();
    if (v && actual && !v.contains(actual)) actual = null;
    if (!actual || !actual.isConnected || !seVe(actual)) {
      const lista = candidatos();
      if (!lista.length) return pintar();
      if (v) marcar(inicial(lista), true);
      else if (dondeEstaba) {
        // Al volver atrás las filas se van cargando: se espera a que reaparezca lo marcado.
        const vuelve = lista.includes(dondeEstaba.e) ? dondeEstaba.e : parecido(lista, dondeEstaba);
        const espera = dondeEstaba.href ? 8000 : 1000;
        if (vuelve) marcar(vuelve);
        else if (Date.now() - desdeQue > espera) marcar(elMasCerca(lista, dondeEstaba));
      } else {
        // En una página recién abierta se marca cuando ya cargó algo que ver.
        const primero = inicial(lista);
        if (primero.matches('a[href*="/ver/"]')) marcar(primero, true);
      }
    }
    pintar();
  }

  addEventListener('popstate', () => {
    volviendo = true;
  });
  addEventListener('scroll', pintar, true);
  addEventListener('resize', pintar);
  setInterval(vigilar, 400);

  Object.defineProperty(window, 'chauFlechas', {
    configurable: true,
    value: {
      tecla(nombre) {
        if (enCapitulo()) return 'libre';
        if (nombre === 'atras') return atras();
        escondido = false;
        return nombre === 'ok' ? aceptar() : mover(nombre);
      },
      puntero(si) {
        escondido = si;
        pintar();
      },
    },
  });
})();
