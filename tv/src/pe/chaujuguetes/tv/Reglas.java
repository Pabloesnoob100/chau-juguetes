package pe.chaujuguetes.tv;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Decisiones que no dependen de Android, para probarlas en la PC. */
final class Reglas {
    static final String SITIO = "https://play.mercadolibre.com.pe";

    private static final Pattern CAPITULO =
            Pattern.compile(Pattern.quote(SITIO) + "/ver/[^/?#]+/[^/?#]+/player(?:[?#].*)?");
    private static final Pattern INICIO = Pattern.compile(Pattern.quote(SITIO) + "/?(?:[?#].*)?");

    /** Un capítulo o película reproduciéndose (no un tráiler): ahí vuelve la app al abrirse. */
    static boolean esCapitulo(String direccion) {
        return direccion != null && CAPITULO.matcher(direccion).matches()
                && !direccion.contains("isTrailer=true");
    }

    static boolean esInicio(String direccion) {
        return direccion != null && INICIO.matcher(direccion).matches();
    }

    /** La web debe tratar a la tele como una computadora, que es donde saltar.js ya funciona. */
    static String agenteDeComputadora(String original) {
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(original == null ? "" : original);
        String version = m.find() ? m.group(1) : "140";
        return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/"
                + version + ".0.0.0 Safari/537.36";
    }

    /** Solo a Mercado Libre se le presta el módulo de video protegido. */
    static boolean esDeMercadoLibre(String servidor) {
        return servidor != null
                && (servidor.equals("mercadolibre.com.pe") || servidor.endsWith(".mercadolibre.com.pe"));
    }
}
