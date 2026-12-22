package pe.chaujuguetes.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.View;

/** Dibuja el puntero encima de la página y lo esconde solo a los pocos segundos. */
final class CursorView extends View {
    private static final long DURACION_MS = 5000;

    private final Cursor cursor;
    private final Paint relleno = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint borde = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float radio;
    private boolean aLaVista;
    private final Runnable alRato = this::esconder;

    CursorView(Context contexto, Cursor cursor) {
        super(contexto);
        this.cursor = cursor;
        float dp = contexto.getResources().getDisplayMetrics().density;
        radio = 10 * dp;
        relleno.setColor(0xE6FFE600);
        borde.setColor(0xFF000000);
        borde.setStyle(Paint.Style.STROKE);
        borde.setStrokeWidth(3 * dp);
        setFocusable(false);
    }

    boolean aLaVista() {
        return aLaVista;
    }

    void mostrar() {
        aLaVista = true;
        removeCallbacks(alRato);
        postDelayed(alRato, DURACION_MS);
        invalidate();
    }

    void esconder() {
        removeCallbacks(alRato);
        aLaVista = false;
        invalidate();
    }

    @Override
    protected void onSizeChanged(int ancho, int alto, int anchoAntes, int altoAntes) {
        cursor.medidas(ancho, alto);
    }

    @Override
    protected void onDraw(Canvas lienzo) {
        if (!aLaVista) return;
        lienzo.drawCircle(cursor.x, cursor.y, radio, relleno);
        lienzo.drawCircle(cursor.x, cursor.y, radio, borde);
    }
}
