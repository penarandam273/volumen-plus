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
    public static final int NIVELES = 10;

    public static final String[] MODOS = {"Potente y armónico", "Voces claras", "Bajo fuerte"};
    private static final int[][] MODO_BANDAS = {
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
            {-8, -5, -1, 2, 1, 0, 0, 0, 0, 0},
            {1, 1, 0, 0, 0, 0, 0, 0, -1, -1},    // audífonos: ya tienen bajo, agudos un poco más suaves
            {-2, 1, 1, 0, -1, 0, 0, 0, 0, 0},    // parlante Bluetooth
            {0, 1, 1, -1, -1, 0, 0, 1, 0, 0},    // carro: compensa el ruido del motor
            {0, 0, 0, 0, 0, 0, 0, 0, 0, 0},      // equipo de sonido: ellos ya tienen fuerza
            {-3, -2, 0, 0, 0, 1, 1, 0, 0, 0},    // televisor: voces claras
    };
    /** Refuerzo máximo (dB) por equipo con el nivel al 10. Más que esto y se aplasta el sonido. */
    private static final int[] TOPE_EQUIPO = {10, 10, 6, 9, 10, 4, 6};

    private final SharedPreferences p;

    public Ajustes(Context c) {
        p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        // 2.1: estrena la ecualización nueva una sola vez (las curvas viejas tenían mucho brillo)
        if (p.getInt("esquema", 0) < 10) {
            p.edit().putInt("yt_modo", 0).putInt("yt_nivel", 6).putInt("esquema", 10).apply();
        }
    }

    public boolean activo() { return p.getBoolean("activo", true); }
    public void setActivo(boolean v) { p.edit().putBoolean("activo", v).apply(); }

    /** Nivel de potencia de 0 a 10. */
    public int nivel() { return Math.max(0, Math.min(NIVELES, p.getInt("yt_nivel", 6))); }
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
     * @return arreglo de 11 valores: 10 bandas (dB) y, al final, el refuerzo en décimas de dB
     */
    public static int[] calcular(int modo, int equipo, int nivel, float volumen) {
        int[] m = curvaModo(modo), e = curvaEquipo(equipo);
        float k = Math.max(0f, Math.min(1f, (volumen - 0.8f) / 0.2f));
        int[] r = new int[11];
        for (int i = 0; i < 10; i++) {
            float v = m[i] + e[i];
            if (i <= 2) v -= 2f * k;      // 31-125 Hz: menos bajo a todo volumen
            r[i] = Math.max(-12, Math.min(9, Math.round(v)));
        }
        float refuerzo = topeEquipo(equipo) * Math.max(0, Math.min(NIVELES, nivel)) / (float) NIVELES - 3f * k;
        r[10] = Math.round(Math.max(0f, refuerzo) * 10f);
        return r;
    }
}
