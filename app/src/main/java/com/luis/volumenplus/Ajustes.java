package com.luis.volumenplus;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * Ajustes de Volumen+ 2.1 (solo refuerzo para YouTube).
 *
 * Curvas de 10 bandas: 31, 62, 125, 250, 500, 1k, 2k, 4k, 8k y 16k Hz.
 * Pensadas para sonar potentes pero armónicas: bajo firme en 62-250 Hz, medios limpios y agudos suaves
 * (en la 2.0.22 la suma de modo + claridad + curva del celular subía 4-8 kHz hasta +8 dB: demasiado brillo).
 */
public class Ajustes {

    public static final String PREFS = "volumen_pro";
    /** 0-10 = normal; 11 y 12 = LÍMITE (techo de +18 y +20 dB). */
    public static final int NIVELES = 12;
    public static final int NORMAL = 10;

    public static final String[] MODOS = {"Turbo (picó)", "Potente y armónico", "Voces claras", "Bajo fuerte"};
    private static final int[][] MODO_BANDAS = {
            // Turbo / picó: golpe de bajo (62-125 Hz), sin "barro" en 500 Hz, medios presentes (2-4 kHz, las voces
            // "rajadas" de la champeta y el vallenato) y brillo moderado. En el parlante del celular la curva del
            // equipo quita el sub-bajo y el golpe pasa a 125-250 Hz, que es lo que ese parlante sí puede dar.
            {1, 6, 5, 1, -3, -1, 2, 2, 0, -1},
            {0, 3, 4, 2, -1, 0, 1, 0, -2, -3},   // potente y armónico (de fábrica)
            {-2, 0, 1, 0, -1, 1, 3, 1, -1, -2},  // voces claras: noticias, podcasts, karaoke
            {2, 5, 5, 2, -2, -1, 0, 0, -2, -3},  // bajo fuerte: vallenato, reggaetón, champeta
    };

    /** Dónde suena: cada equipo tiene su curva y su refuerzo máximo sin distorsión. */
    public static final String[] EQUIPOS = {"Automático", "Celular", "Audífonos", "Parlante Bluetooth", "Carro", "Equipo de sonido", "Televisor"};
    private static final int[][] CURVA_EQUIPO = {
            {0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
            // parlante del celular: no reproduce sub-bajo; pedírselo solo lo hace vibrar y distorsionar.
            // El "golpe" que sí se oye en un celular está en 150-300 Hz.
            {-10, -8, -2, 2, 1, 0, 0, 0, 0, 0},
            {1, 1, 0, 0, 0, 0, 0, 0, -1, -1},    // audífonos: ya tienen bajo, agudos un poco más suaves
            {-2, 1, 1, 0, -1, 0, 0, 0, 0, 0},    // parlante Bluetooth
            {0, 1, 1, -1, -1, 0, 0, 1, 0, 0},    // carro: compensa el ruido del motor
            {0, 0, 0, 0, 0, 0, 0, 0, 0, 0},      // equipo de sonido: ellos ya tienen fuerza
            {-3, -2, 0, 0, 0, 1, 1, 0, 0, 0},    // televisor: voces claras
    };
    /** Refuerzo máximo (dB) por equipo con el nivel al 10. Más que esto y se aplasta el sonido. */
    private static final int[] TOPE_EQUIPO = {12, 12, 6, 14, 14, 10, 8};
    /** Equipos externos (Bluetooth, carro, equipo de sonido, TV): potencia completa, sin rebaja a todo volumen. */
    public static boolean externo(int e) { return e >= 3; }
    /** Techo de ganancia total: 16 dB en equipos externos, 14 dB en celular y audífonos. */
    public static float techo(int e) { return externo(e) ? 16f : 14f; }

    private final SharedPreferences p;

    public Ajustes(Context c) {
        p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        // 2.1: estrena la ecualización nueva una sola vez (las curvas viejas tenían mucho brillo)
        if (p.getInt("esquema", 0) < 13) {
            // 2.4: Turbo al LÍMITE una sola vez (después respeta lo que elijas)
            p.edit().putInt("yt_modo", 0).putInt("yt_nivel", NIVELES).putInt("esquema", 13).apply();
        }
    }

    public boolean activo() { return p.getBoolean("activo", true); }
    public void setActivo(boolean v) { p.edit().putBoolean("activo", v).apply(); }

    /** Nivel de potencia de 0 a 10. */
    public int nivel() { return Math.max(0, Math.min(NIVELES, p.getInt("yt_nivel", NIVELES))); }
    public void setNivel(int v) { p.edit().putInt("yt_nivel", Math.max(0, Math.min(NIVELES, v))).apply(); }

    public int modo() { return Math.max(0, Math.min(MODOS.length - 1, p.getInt("yt_modo", 0))); }
    public void setModo(int m) { p.edit().putInt("yt_modo", Math.max(0, Math.min(MODOS.length - 1, m))).apply(); }

    public int equipo() { return Math.max(0, Math.min(EQUIPOS.length - 1, p.getInt("equipo", 0))); }
    public void setEquipo(int e) { p.edit().putInt("equipo", Math.max(0, Math.min(EQUIPOS.length - 1, e))).apply(); }

    public static int[] curvaModo(int m) { return MODO_BANDAS[Math.max(0, Math.min(MODO_BANDAS.length - 1, m))]; }
    public static int[] curvaEquipo(int e) { return CURVA_EQUIPO[Math.max(0, Math.min(CURVA_EQUIPO.length - 1, e))]; }
    public static int topeEquipo(int e) { return TOPE_EQUIPO[Math.max(0, Math.min(TOPE_EQUIPO.length - 1, e))]; }

    /**
     * Curva final y refuerzo para un equipo y un volumen del teléfono.
     * Cuando el volumen del teléfono pasa del 80 %, el refuerzo baja hasta 3 dB y el bajo hasta 2 dB:
     * así, al subir el volumen, el parlante no se distorsiona (la mayor parte de la fuerza ya la pone el teléfono).
     *
     * @param volumen fracción del volumen de música del teléfono (0 a 1)
     * @return arreglo de 12 valores: 10 bandas (dB), el refuerzo y el techo de ganancia total (ambos en décimas de dB)
     */
    public static int[] calcular(int modo, int equipo, int nivel, float volumen) {
        int[] m = curvaModo(modo), e = curvaEquipo(equipo);
        nivel = Math.max(0, Math.min(NIVELES, nivel));
        // Solo en el parlante del celular y en audífonos se baja algo a todo volumen (cuidan el parlante y el oído).
        // Por Bluetooth, carro o equipo de sonido la potencia queda completa: el amplificador del parlante la aguanta.
        float k = externo(equipo) ? 0f : Math.max(0f, Math.min(1f, (volumen - 0.8f) / 0.2f));
        // Compensación de sonoridad (curvas de Fletcher-Munson): a volumen bajito el oído pierde bajo,
        // así que se le suma hasta 2 dB por debajo de la mitad del volumen.
        float bajito = Math.max(0f, Math.min(1f, (0.5f - volumen) / 0.5f));
        // LÍMITE (niveles 11 y 12): como un maximizador de masterización. El bajo profundo (31-125 Hz) cede 1-2 dB de
        // espacio y ese espacio se usa para subir todo, sobre todo voces e instrumentos, que es donde el oído siente
        // el volumen. Así suena más fuerte sin que el bajo haga "bombear" el limitador (lo que callaba el sonido).
        int limite = equipo == 2 ? 0 : Math.max(0, nivel - NORMAL);   // en audífonos no se pasa del normal (oído)
        int[] r = new int[12];
        for (int i = 0; i < 10; i++) {
            float v = m[i] + e[i];
            if (i <= 2) v -= 2f * k + limite;   // 31-125 Hz: menos bajo a todo volumen y en LÍMITE
            if (i >= 1 && i <= 3) v += 2f * bajito;
            r[i] = Math.max(-12, Math.min(9, Math.round(v)));
        }
        int pico = 0;
        for (int i = 0; i < 10; i++) pico = Math.max(pico, r[i]);
        float techo = techo(equipo) + 2f * limite;  // +16 → +18 → +20 dB en Bluetooth
        // la barra reparte de 0 a 10 el espacio hasta el techo normal; 11 y 12 usan todo el espacio del LÍMITE
        float maximo = Math.min(topeEquipo(equipo) + 2f * limite, techo - pico);
        float parte = Math.min(nivel, NORMAL) / (float) NORMAL;
        float refuerzo = (limite > 0 ? maximo : maximo * parte) - 3f * k;
        r[10] = Math.round(Math.max(0f, refuerzo) * 10f);
        // el techo total también baja a todo volumen (si no, el refuerzo recupera lo que se le quitó al bajo)
        r[11] = Math.round((techo - 3f * k) * 10f);
        return r;
    }

}
