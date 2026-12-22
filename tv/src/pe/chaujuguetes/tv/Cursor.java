package pe.chaujuguetes.tv;

/** El puntero que se mueve con las flechas del control. Sin nada de Android, para probarlo en la PC. */
final class Cursor {
    float x, y;
    private float ancho, alto;

    void medidas(float nuevoAncho, float nuevoAlto) {
        if (ancho == 0 || alto == 0) {
            x = nuevoAncho / 2;
            y = nuevoAlto / 2;
        }
        ancho = nuevoAncho;
        alto = nuevoAlto;
        x = acotar(x, ancho);
        y = acotar(y, alto);
    }

    /** Cuánto avanza cada pulsación: al mantener la flecha va acelerando. */
    float paso(int repeticion) {
        return ancho / 64f * Math.min(1f + repeticion / 3f, 5f);
    }

    /**
     * Mueve el puntero; dx y dy son -1, 0 o 1.
     * Devuelve true si empuja contra un borde: entonces toca desplazar la página.
     */
    boolean mover(int dx, int dy, int repeticion) {
        float p = paso(repeticion);
        float nx = x + dx * p;
        float ny = y + dy * p;
        x = acotar(nx, ancho);
        y = acotar(ny, alto);
        return x != nx || y != ny;
    }

    private static float acotar(float valor, float tope) {
        return Math.max(0, Math.min(valor, Math.max(0, tope - 1)));
    }
}
