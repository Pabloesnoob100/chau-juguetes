package pe.chaujuguetes.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

/**
 * La web de Mercado Play en la tele, con el mismo saltar.js de la extensión. Las flechas del
 * control saltan entre tarjetas y botones (flechas.js) y, si se mantiene OK, mueven un puntero
 * como un mouse. No guarda ni toca el contenido: es un navegador de un solo sitio.
 */
public class MainActivity extends Activity {
    // Acciones sobre el video grande (el del capítulo). El guion devuelve true si había uno.
    private static final String CON_EL_VIDEO =
            "(()=>{const v=[...document.querySelectorAll('video')]"
            + ".find(e=>e.currentSrc&&e.getBoundingClientRect().width>innerWidth*0.6);"
            + "if(!v)return false;%s;return true})()";
    private static final String ALTERNAR = "v.paused?v.play():v.pause()";
    private static final String SEGUIR = "v.play()";
    private static final String PAUSAR = "v.pause()";
    private static final String ATRASAR = "v.currentTime-=10";
    private static final String ADELANTAR = "v.currentTime+=10";
    private static final String HAY_ALGO_SONANDO =
            "[...document.querySelectorAll('video')].some(v=>!v.paused&&!v.ended)";
    private static final String TERMINO =
            "[...document.querySelectorAll('video')].some(v=>v.currentSrc&&v.ended)";

    private static final long OK_SOSTENIDO_MS = 700;
    private static final long PASO_FLECHA_MS = 160; // con la flecha mantenida
    private static final String ULTIMO = "ultimo";  // el último capítulo que se puso

    private final Cursor cursor = new Cursor();
    private FrameLayout raiz;
    private WebView web;
    private CursorView puntero;
    private View pantallaCompleta;
    private WebChromeClient.CustomViewCallback cerrarPantallaCompleta;
    private String direccion = Reglas.SITIO + "/";
    private boolean conPuntero;      // se pidió el puntero manteniendo OK
    private boolean okApretado;
    private boolean okSostenido;
    private long ultimaFlecha;
    private boolean borrarHistorial; // al llegar al inicio, que Atrás cierre la app
    private boolean yaTermino;       // el video se veía terminado la vez anterior

    /** La pantalla queda encendida solo mientras hay un video corriendo. */
    private final Runnable vigilar = new Runnable() {
        @Override
        public void run() {
            if (web == null) return;
            web.evaluateJavascript(HAY_ALGO_SONANDO, sonando -> {
                if ("true".equals(sonando)) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
            // Lo que ya se terminó de ver no se vuelve a abrir solo. Tiene que verse terminado
            // dos veces seguidas: entre un tramo y otro puede parecerlo un momento.
            if (Reglas.esCapitulo(direccion)) {
                web.evaluateJavascript(TERMINO, respuesta -> {
                    boolean termino = "true".equals(respuesta);
                    if (termino && yaTermino) guardado().edit().remove(ULTIMO).apply();
                    else if (!termino) recordar(direccion);
                    yaTermino = termino;
                });
            }
            raiz.postDelayed(this, 10000);
        }
    };

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        raiz = new FrameLayout(this);
        raiz.setBackgroundColor(Color.BLACK);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        puntero = new CursorView(this, cursor);
        raiz.addView(web, llenar());
        raiz.addView(puntero, llenar());
        setContentView(raiz);
        configurar();
        if (estado == null || web.restoreState(estado) == null) {
            web.loadUrl(estado == null ? dondeSeQuedo() : estado.getString("direccion", direccion));
        }
        web.requestFocus();
    }

    /** El último capítulo que se puso (la web recuerda el minuto); si no hay, el inicio. */
    private String dondeSeQuedo() {
        String ultimo = guardado().getString(ULTIMO, null);
        if (!Reglas.esCapitulo(ultimo)) return direccion;
        avisar("Sigues donde te quedaste. Atrás para ir al inicio.");
        return ultimo;
    }

    private SharedPreferences guardado() {
        return getSharedPreferences("chau", MODE_PRIVATE);
    }

    private void recordar(String url) {
        if (Reglas.esCapitulo(url)) guardado().edit().putString(ULTIMO, url).apply();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configurar() {
        WebSettings ajustes = web.getSettings();
        ajustes.setJavaScriptEnabled(true);
        ajustes.setDomStorageEnabled(true);
        ajustes.setMediaPlaybackRequiresUserGesture(false);
        ajustes.setUseWideViewPort(true);
        ajustes.setLoadWithOverviewMode(true);
        ajustes.setAllowFileAccess(false);
        ajustes.setAllowContentAccess(false);
        ajustes.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        ajustes.setUserAgentString(Reglas.agenteDeComputadora(ajustes.getUserAgentString()));
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        // Solo en la compilación de prueba se puede inspeccionar la página desde la PC.
        WebView.setWebContentsDebuggingEnabled(
                (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web.setWebViewClient(new Paginas());
        web.setWebChromeClient(new Ventana());
        inyectar();
    }

    /** saltar.js (el mismo de la extensión) y lo de la tele, antes de que corra la página. */
    private void inyectar() {
        PackageInfo motor = WebViewCompat.getCurrentWebViewPackage(this);
        boolean puede = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        Log.i("ChauTV", "WebView " + (motor == null ? "?" : motor.versionName)
                + ", inyección al arrancar la página: " + (puede ? "sí" : "no"));
        if (!puede) {
            avisar("Actualiza «Android System WebView»: sin eso no se saltan los anuncios");
            return;
        }
        for (String guion : new String[] {"saltar.js", "tele.js", "flechas.js"}) {
            try (InputStream entrada = getAssets().open(guion)) {
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                byte[] tramo = new byte[8192];
                for (int n; (n = entrada.read(tramo)) > 0; ) bytes.write(tramo, 0, n);
                WebViewCompat.addDocumentStartJavaScript(web,
                        "if (window.top === window) {\n" + bytes.toString("UTF-8") + "\n}",
                        Collections.singleton(Reglas.SITIO));
            } catch (IOException e) {
                avisar("Falta " + guion + " dentro de la app");
            }
        }
    }

    // ---- Control remoto ----

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        // Lo que escribe el teclado en pantalla pasa de largo.
        if (web == null || (e.getFlags() & KeyEvent.FLAG_SOFT_KEYBOARD) != 0) {
            return super.dispatchKeyEvent(e);
        }
        final int tecla = e.getKeyCode();
        final boolean abajo = e.getAction() == KeyEvent.ACTION_DOWN;
        final boolean primera = abajo && e.getRepeatCount() == 0;
        switch (tecla) {
            case KeyEvent.KEYCODE_DPAD_UP:
                if (abajo) flecha(e, "arriba", 0, -1);
                return true;
            case KeyEvent.KEYCODE_DPAD_DOWN:
                if (abajo) flecha(e, "abajo", 0, 1);
                return true;
            case KeyEvent.KEYCODE_DPAD_LEFT:
                if (abajo) flecha(e, "izquierda", -1, 0);
                return true;
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                if (abajo) flecha(e, "derecha", 1, 0);
                return true;
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
                // Con un teclado de verdad, Enter es para la página (enviar un formulario).
                if (e.getDevice() != null
                        && e.getDevice().getKeyboardType() == InputDevice.KEYBOARD_TYPE_ALPHABETIC) {
                    return super.dispatchKeyEvent(e);
                }
                // fall through: en un control remoto, Enter es el botón OK
            case KeyEvent.KEYCODE_DPAD_CENTER:
                botonOk(e);
                return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                if (primera) conElVideo(ALTERNAR, null);
                return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY:
                if (primera) conElVideo(SEGUIR, null);
                return true;
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                if (primera) conElVideo(PAUSAR, null);
                return true;
            case KeyEvent.KEYCODE_MEDIA_REWIND:
                if (primera) conElVideo(ATRASAR, null);
                return true;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                if (primera) conElVideo(ADELANTAR, null);
                return true;
            default:
                return super.dispatchKeyEvent(e);
        }
    }

    /** En el capítulo, o si se pidió el puntero: lo de siempre. En el resto manda flechas.js. */
    private void flecha(KeyEvent e, String nombre, int dx, int dy) {
        final int repeticion = e.getRepeatCount();
        if (conPuntero || (puntero.aLaVista() && Reglas.esCapitulo(direccion))) {
            flechaDeSiempre(dx, dy, repeticion);
            return;
        }
        if (repeticion > 0 && e.getEventTime() - ultimaFlecha < PASO_FLECHA_MS) return;
        ultimaFlecha = e.getEventTime();
        enLaPagina(nombre, () -> flechaDeSiempre(dx, dy, repeticion));
    }

    private void flechaDeSiempre(int dx, int dy, int repeticion) {
        // Con el puntero escondido y el capítulo en pantalla, a los lados son 10 s.
        if (dy != 0 || puntero.aLaVista()) mover(dx, dy, repeticion);
        else if (repeticion == 0) conElVideo(dx < 0 ? ATRASAR : ADELANTAR, () -> mover(dx, 0, 0));
    }

    /** OK actúa al soltarlo; mantenido, cambia entre flechas y puntero. */
    private void botonOk(KeyEvent e) {
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            if (e.getRepeatCount() == 0) {
                okApretado = true;
                okSostenido = false;
            } else if (okApretado && !okSostenido
                    && e.getEventTime() - e.getDownTime() >= OK_SOSTENIDO_MS) {
                okSostenido = true;
                cambiarPuntero();
            }
            return;
        }
        if (okApretado && !okSostenido && !e.isCanceled()) aceptar();
        okApretado = false;
    }

    private void aceptar() {
        if (conPuntero || (puntero.aLaVista() && Reglas.esCapitulo(direccion))) okDeSiempre();
        else enLaPagina("ok", this::okDeSiempre);
    }

    private void okDeSiempre() {
        if (puntero.aLaVista()) {
            puntero.mostrar();
            tocar(cursor.x, cursor.y);
        } else {
            conElVideo(ALTERNAR, puntero::mostrar);
        }
    }

    private void cambiarPuntero() {
        conPuntero = !conPuntero;
        avisarPuntero();
        if (conPuntero) puntero.mostrar();
        else puntero.esconder();
        Toast.makeText(this, conPuntero ? "Puntero. Mantén OK para volver a las flechas." : "Flechas",
                Toast.LENGTH_SHORT).show();
    }

    private void avisarPuntero() {
        if (web != null) {
            web.evaluateJavascript("window.chauFlechas&&chauFlechas.puntero(" + conPuntero + ")", null);
        }
    }

    /** Le pasa la tecla a flechas.js; si no está (otra web) o no le toca, hace lo de siempre. */
    private void enLaPagina(String tecla, Runnable siNo) {
        web.evaluateJavascript(
                "window.chauFlechas?chauFlechas.tecla('" + tecla + "'):'libre'", respuesta -> {
            if (web == null) return;
            if (respuesta == null || respuesta.equals("null") || respuesta.equals("\"libre\"")) {
                siNo.run();
                return;
            }
            puntero.esconder();
            if (!respuesta.startsWith("{")) return;
            try { // hay que tocar un punto de la página, dado en fracciones de la pantalla
                JSONObject donde = new JSONObject(respuesta);
                tocar((float) (donde.getDouble("x") * web.getWidth()),
                        (float) (donde.getDouble("y") * web.getHeight()));
            } catch (JSONException error) {
                Log.w("ChauTV", "respuesta que no se entiende: " + respuesta);
            }
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (pantallaCompleta != null) quitarPantallaCompleta();
        else if (web == null) super.onBackPressed();
        else web.evaluateJavascript(
                "window.chauFlechas?chauFlechas.tecla('atras'):'libre'", respuesta -> {
            if (!"\"hecho\"".equals(respuesta)) atras(); // 'hecho': cerró una lista abierta
        });
    }

    @SuppressWarnings("deprecation")
    private void atras() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else if (web != null && Reglas.esCapitulo(direccion)) {
            // La app abrió directo en el capítulo: Atrás lleva al inicio y de ahí se sale.
            borrarHistorial = true;
            web.loadUrl(Reglas.SITIO + "/");
        } else {
            super.onBackPressed();
        }
    }

    private void conElVideo(String accion, Runnable siNoHay) {
        web.evaluateJavascript(String.format(CON_EL_VIDEO, accion), habia -> {
            if (!"true".equals(habia) && siNoHay != null) siNoHay.run();
        });
    }

    private void mover(int dx, int dy, int repeticion) {
        boolean enElBorde = cursor.mover(dx, dy, repeticion);
        puntero.mostrar();
        raton(MotionEvent.ACTION_HOVER_MOVE, 0, 0); // para que asomen los controles de la página
        if (enElBorde) raton(MotionEvent.ACTION_SCROLL, dx, dy);
    }

    private View destino() {
        return pantallaCompleta != null ? pantallaCompleta : web;
    }

    /** Un evento de mouse donde está el puntero: pasar por encima o girar la rueda. */
    private void raton(int accion, int dx, int dy) {
        MotionEvent.PointerProperties propiedades = new MotionEvent.PointerProperties();
        propiedades.toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords donde = new MotionEvent.PointerCoords();
        donde.x = cursor.x;
        donde.y = cursor.y;
        donde.setAxisValue(MotionEvent.AXIS_HSCROLL, dx);
        donde.setAxisValue(MotionEvent.AXIS_VSCROLL, -dy); // en Android, rueda hacia arriba es positiva
        long ahora = SystemClock.uptimeMillis();
        MotionEvent evento = MotionEvent.obtain(ahora, ahora, accion, 1,
                new MotionEvent.PointerProperties[] {propiedades},
                new MotionEvent.PointerCoords[] {donde},
                0, 0, 1, 1, 0, 0, InputDevice.SOURCE_MOUSE, 0);
        destino().dispatchGenericMotionEvent(evento);
        evento.recycle();
    }

    private void tocar(float x, float y) {
        long ahora = SystemClock.uptimeMillis();
        for (int accion : new int[] {MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
            long cuando = accion == MotionEvent.ACTION_UP ? ahora + 50 : ahora;
            MotionEvent evento = MotionEvent.obtain(ahora, cuando, accion, x, y, 0);
            evento.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            destino().dispatchTouchEvent(evento);
            evento.recycle();
        }
    }

    // ---- Página y ventana ----

    private final class Paginas extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView vista, WebResourceRequest pedido) {
            // Solo páginas web: nada de saltar a otras apps (intent://, market://, meli://).
            String esquema = pedido.getUrl().getScheme();
            return !"https".equals(esquema) && !"http".equals(esquema);
        }

        @Override
        public void doUpdateVisitedHistory(WebView vista, String url, boolean recarga) {
            if (!url.equals(direccion)) yaTermino = false;
            direccion = url;
            recordar(url);
        }

        @Override
        public void onPageFinished(WebView vista, String url) {
            if (borrarHistorial && Reglas.esInicio(url)) {
                borrarHistorial = false;
                vista.clearHistory();
            }
            if (conPuntero) avisarPuntero(); // la página nueva no sabe que se está con el puntero
        }

        @Override
        public boolean onRenderProcessGone(WebView vista, RenderProcessGoneDetail detalle) {
            // Si la tele se queda sin memoria, se rehace la pantalla en vez de cerrarse la app.
            raiz.removeCallbacks(vigilar);
            raiz.removeView(vista);
            vista.destroy();
            web = null;
            recreate();
            return true;
        }
    }

    private final class Ventana extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest pedido) {
            // Lo único que se concede es el video protegido, y solo a Mercado Libre.
            if (Reglas.esDeMercadoLibre(pedido.getOrigin().getHost())) {
                for (String recurso : pedido.getResources()) {
                    if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(recurso)) {
                        pedido.grant(new String[] {recurso});
                        return;
                    }
                }
            }
            pedido.deny();
        }

        @Override
        public void onShowCustomView(View vista, CustomViewCallback alCerrar) {
            if (pantallaCompleta != null) {
                alCerrar.onCustomViewHidden();
                return;
            }
            pantallaCompleta = vista;
            cerrarPantallaCompleta = alCerrar;
            raiz.addView(vista, raiz.indexOfChild(puntero), llenar()); // debajo del puntero
        }

        @Override
        public void onHideCustomView() {
            quitarPantallaCompleta();
        }
    }

    private void quitarPantallaCompleta() {
        if (pantallaCompleta == null) return;
        raiz.removeView(pantallaCompleta);
        pantallaCompleta = null;
        cerrarPantallaCompleta.onCustomViewHidden();
    }

    // ---- Ciclo de vida ----

    @Override
    protected void onResume() {
        super.onResume();
        if (web == null) return;
        web.onResume();
        raiz.post(vigilar);
    }

    @Override
    protected void onPause() {
        raiz.removeCallbacks(vigilar);
        if (web != null) {
            web.evaluateJavascript("document.querySelectorAll('video').forEach(v=>v.pause())", null);
            web.onPause();
        }
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle salida) {
        super.onSaveInstanceState(salida);
        salida.putString("direccion", direccion);
        if (web != null) web.saveState(salida);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            raiz.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void avisar(String texto) {
        Toast.makeText(this, texto, Toast.LENGTH_LONG).show();
    }

    private static FrameLayout.LayoutParams llenar() {
        return new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }
}
