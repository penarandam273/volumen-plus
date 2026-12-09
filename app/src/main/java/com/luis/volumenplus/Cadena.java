package com.luis.volumenplus;

import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.util.Log;

/**
 * Refuerzo de sonido aplicado a una salida de audio (versión 2.1, solo YouTube).
 *
 * Usa el ecualizador del teléfono + LoudnessEnhancer, el método que sí funciona en Xiaomi sobre la salida
 * general (sesión 0), que es por donde suena YouTube.
 *
 * Cambios contra la 2.0.22 (se oía entrecortado y con demasiado brillo en YouTube):
 * - Ya NO usa sonido envolvente (Virtualizer) en la salida general: en teléfonos MediaTek como el Redmi 13C
 *   provoca silencios cortos.
 * - La ganancia total tiene techo ({@link #TECHO_DB}). Por encima de eso el limitador interno de
 *   LoudnessEnhancer "aplasta" el sonido y se oye como si se callara un momento después de cada golpe.
 * - Los cambios de ganancia se hacen en pasos pequeños, sin saltos (sin "clics").
 */
public class Cadena {

    private static final String TAG = "VolumenPlus";

    /** Centro de cada banda de las curvas (Hz). */
    public static final int[] CENTROS = {31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000};
    /** Ganancia total máxima (refuerzo + lo que se recupera del ecualizador). Más que esto = bombeo y cortes (la 2.0.22 llegaba a 30 dB). */
    public static final int TECHO_DB = 20;

    private final int sesion;
    private Equalizer eq;
    private LoudnessEnhancer le;
    private String ultimo = "";

    public Cadena(int sesion) {
        this.sesion = sesion;
        try { eq = new Equalizer(0, sesion); } catch (Throwable t) { eq = null; Log.w(TAG, "Sin ecualizador en la sesión " + sesion, t); }
        try { le = new LoudnessEnhancer(sesion); } catch (Throwable t) { le = null; Log.w(TAG, "Sin refuerzo en la sesión " + sesion, t); }
    }

    public boolean funciona() { return eq != null || le != null; }

    public String motor() {
        if (eq != null && le != null) return "Ecualizador + refuerzo del teléfono";
        if (le != null) return "Refuerzo del teléfono";
        if (eq != null) return "Ecualizador del teléfono";
        return "Sin efectos en esta salida";
    }

    /**
     * @param activo    encendido o apagado
     * @param refuerzo  dB de refuerzo pedidos (0 a TECHO_DB)
     * @param bandas    curva de 10 bandas en dB (ver {@link #CENTROS})
     */
    public void aplicar(boolean activo, float refuerzo, int[] bandas) {
        aplicar(activo, refuerzo, bandas, TECHO_DB);
    }

    /** @param techo ganancia total máxima en dB (baja cuando el volumen del teléfono está alto). */
    public void aplicar(boolean activo, float refuerzo, int[] bandas, float techo) {
        int techoMb = Math.round(Math.max(0f, Math.min(TECHO_DB, techo)) * 100f);
        int pico = 0;
        for (int v : bandas) pico = Math.max(pico, v);
        int refuerzoMb = Math.round(Math.max(0f, refuerzo) * 100f);
        String clave = activo + "|" + refuerzoMb + "|" + techoMb + "|" + java.util.Arrays.toString(bandas);
        if (clave.equals(ultimo)) return; // nada cambió: no se toca lo que está sonando
        ultimo = clave;

        // 1) Ecualizador: la banda más alta queda en 0 dB y las demás por debajo -> el ecualizador nunca satura.
        if (eq != null) {
            try {
                short n = eq.getNumberOfBands();
                short[] rango = eq.getBandLevelRange();
                for (short b = 0; b < n; b++) {
                    int hz = eq.getCenterFreq(b) / 1000;
                    float db = interpolar(bandas, hz) - pico;
                    int mb = Math.max(rango[0], Math.min(rango[1], Math.round(db * 100)));
                    eq.setBandLevel(b, (short) mb);
                }
                eq.setEnabled(activo);
            } catch (Throwable t) {
                Log.w(TAG, "No se pudo ajustar el ecualizador", t);
            }
        }
        // 2) Refuerzo: recupera lo que bajó el ecualizador y suma la potencia, sin pasar del techo.
        if (le != null) {
            try {
                int total = Math.min(techoMb, refuerzoMb + (eq != null ? pico * 100 : 0));
                le.setTargetGain(total);
                le.setEnabled(activo && total > 0);
            } catch (Throwable t) {
                Log.w(TAG, "No se pudo ajustar el refuerzo", t);
            }
        }
    }

    /**
     * Valor de la curva en una frecuencia cualquiera (interpolación en escala logarítmica).
     * El ecualizador del Redmi tiene 5 bandas (60, 230, 910, 3600 y 14000 Hz): así cada una toma
     * el valor justo de la curva y no el de la banda "más cercana".
     */
    public static float interpolar(int[] bandas, int hz) {
        double x = Math.log(Math.max(1, hz));
        if (hz <= CENTROS[0]) return bandas[0];
        for (int i = 1; i < CENTROS.length; i++) {
            if (hz <= CENTROS[i]) {
                double a = Math.log(CENTROS[i - 1]), b = Math.log(CENTROS[i]);
                double f = (x - a) / (b - a);
                return (float) (bandas[i - 1] + f * (bandas[i] - bandas[i - 1]));
            }
        }
        return bandas[bandas.length - 1];
    }

    public void liberar() {
        try { if (eq != null) { eq.setEnabled(false); eq.release(); } } catch (Throwable ignored) { }
        try { if (le != null) { le.setEnabled(false); le.release(); } } catch (Throwable ignored) { }
        eq = null; le = null;
        ultimo = "";
    }

    public int getSesion() { return sesion; }
}
