package pe.chaujuguetes.tv;

/** Pruebas de lo que no depende de Android. Las corre compilar.ps1 antes de empaquetar. */
public final class Pruebas {
    private static int fallos;

    private static void debe(String que, boolean bien) {
        System.out.println((bien ? "  ok    " : "  FALLA ") + que);
        if (!bien) fallos++;
    }

    public static void main(String[] args) {
        Cursor c = new Cursor();
        c.medidas(1920, 1080);
        debe("el puntero arranca al centro", c.x == 960 && c.y == 540);
        debe("un toque avanza 30 px en 1080p", !c.mover(1, 0, 0) && c.x == 990);
        debe("mantener la flecha acelera, con tope", c.paso(12) == 150 && c.paso(500) == 150);
        for (int i = 0; i < 40; i++) c.mover(1, 0, 20);
        debe("no se sale por la derecha", c.x == 1919);
        debe("empujar contra el borde pide desplazar", c.mover(1, 0, 0));
        for (int i = 0; i < 40; i++) c.mover(0, -1, 20);
        debe("no se sale por arriba", c.y == 0 && c.mover(0, -1, 0));
        c.medidas(1280, 720);
        debe("si la pantalla se achica, sigue dentro", c.x == 1279 && c.y == 0);

        String agente = Reglas.agenteDeComputadora("Mozilla/5.0 (Linux; Android 11; MiTV; wv) "
                + "AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.8127.92 Safari/537.36");
        debe("se presenta como Chrome 158 de computadora",
                agente.contains("Windows NT 10.0") && agente.contains("Chrome/158.0.0.0")
                        && !agente.contains("Android") && !agente.contains("wv"));
        debe("reconoce a Mercado Libre",
                Reglas.esDeMercadoLibre("play.mercadolibre.com.pe")
                        && Reglas.esDeMercadoLibre("mercadolibre.com.pe"));
        debe("rechaza nombres parecidos",
                !Reglas.esDeMercadoLibre("falsomercadolibre.com.pe")
                        && !Reglas.esDeMercadoLibre("mercadolibre.com.pe.ejemplo.com")
                        && !Reglas.esDeMercadoLibre(null));

        String sitio = Reglas.SITIO;
        debe("reconoce un capítulo para volver a él",
                Reglas.esCapitulo(sitio + "/ver/mas-guerra-civil/abc123/player?origin=mplay_home")
                        && Reglas.esCapitulo(sitio + "/ver/x/1/player"));
        debe("ni la ficha, ni el inicio, ni un tráiler, ni otra web son un capítulo",
                !Reglas.esCapitulo(sitio + "/ver/x/1?origin=a") && !Reglas.esCapitulo(sitio + "/")
                        && !Reglas.esCapitulo(sitio + "/ver/x/1/player?isTrailer=true")
                        && !Reglas.esCapitulo("https://otro.example/ver/x/1/player")
                        && !Reglas.esCapitulo(null));
        debe("reconoce el inicio",
                Reglas.esInicio(sitio + "/") && Reglas.esInicio(sitio + "/?origin=mplay_home")
                        && !Reglas.esInicio(sitio + "/ver/x/1") && !Reglas.esInicio(null));

        System.out.println(fallos == 0 ? "Todas las pruebas pasan" : fallos + " prueba(s) fallan");
        System.exit(fallos == 0 ? 0 : 1);
    }
}
