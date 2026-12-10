package com.luis.volumenplus;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

/** Volumen+ 2.5: refuerzo turbo para YouTube y accesos a música en alta calidad. */
public class MainActivity extends Activity {

    private static final int FONDO = Color.rgb(11, 18, 32);
    private static final int TARJETA = Color.rgb(20, 30, 50);
    private static final int BOTON = Color.rgb(36, 52, 80);
    private static final int TEXTO = Color.rgb(235, 240, 250);
    private static final int SUAVE = Color.rgb(150, 165, 190);
    private static final int ACENTO = Color.rgb(56, 189, 248);
    private static final int ALERTA = Color.rgb(248, 113, 113);
    private static final int ROJO_YT = Color.rgb(220, 38, 38);

    private Ajustes aj;
    private final Handler h = new Handler(Looper.getMainLooper());

    private Switch swActivo;
    private TextView tEstado, tPotencia, tGuardian, tActualizar;
    private SeekBar sbPotencia;
    private LinearLayout modos, equipos;
    private Button bSeguro, bActualizar;
    private Actualizador.Info nueva;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Guardian.arranque(this);
        if (!Guardian.esOficial(this)) { setContentView(pantallaNoOficial()); return; }
        aj = new Ajustes(this);
        getWindow().setStatusBarColor(FONDO);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 10);
        }
        setContentView(armar());
        enviar(MotorService.A_INICIAR);
        revisarEnSegundoPlano("abriste la app");
        if (Actualizador.tocaRevisar(this)) h.postDelayed(() -> actualizar(false), 4000);
        h.postDelayed(() -> Guardian.marcarBuena(this), 60_000);
    }

    @Override protected void onResume() { super.onResume(); if (aj != null) h.post(refresco); }
    @Override protected void onPause() { super.onPause(); h.removeCallbacks(refresco); }

    private final Runnable refresco = new Runnable() {
        @Override public void run() { pintarEstado(); h.postDelayed(this, 1500); }
    };

    // =====================================================================
    private View armar() {
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(FONDO);
        LinearLayout raiz = new LinearLayout(this);
        raiz.setOrientation(LinearLayout.VERTICAL);
        raiz.setPadding(dp(16), dp(24), dp(16), dp(32));
        sv.addView(raiz);

        TextView titulo = texto("🔊 Volumen+ Turbo", 24, TEXTO);
        titulo.setTypeface(Typeface.DEFAULT_BOLD);
        raiz.addView(titulo);
        raiz.addView(texto("Versión " + Actualizador.nombreActual(this) + " · sonido potente y armónico, sin cortes", 13, SUAVE));

        // ---- refuerzo ----
        LinearLayout c = tarjeta(raiz, "Refuerzo");
        swActivo = interruptor("Refuerzo encendido", aj.activo(), v -> { aj.setActivo(v); aplicar(); });
        c.addView(swActivo);
        tEstado = texto("", 14, SUAVE);
        tEstado.setPadding(0, dp(6), 0, dp(6));
        c.addView(tEstado);

        tPotencia = texto("", 16, TEXTO);
        tPotencia.setPadding(0, dp(10), 0, 0);
        c.addView(tPotencia);
        sbPotencia = new SeekBar(this);
        sbPotencia.setMax(Ajustes.NIVELES);
        sbPotencia.setProgress(aj.nivel());
        sbPotencia.setOnSeekBarChangeListener(new Barra() {
            @Override public void onProgressChanged(SeekBar s, int p, boolean u) { if (u) { aj.setNivel(p); pintarPotencia(); } }
            @Override public void onStopTrackingTouch(SeekBar s) { aplicar(); }
        });
        c.addView(sbPotencia);
        c.addView(texto("11 y 12 = LÍMITE: hasta +20 dB por Bluetooth. Si alguna canción se oye «bombeando» o se calla "
                + "un instante, baja a 10. Por Bluetooth, carro o equipo de sonido la potencia no baja al subir el volumen.", 13, SUAVE));
        pintarPotencia();

        // ---- sonido ----
        LinearLayout s = tarjeta(raiz, "Sonido");
        modos = new LinearLayout(this);
        modos.setOrientation(LinearLayout.VERTICAL);
        s.addView(modos);
        pintarModos();

        s.addView(subtitulo("¿Dónde lo escuchas?"));
        HorizontalScrollView hs = new HorizontalScrollView(this);
        equipos = fila();
        hs.addView(equipos);
        s.addView(hs);
        pintarEquipos();

        // ---- YouTube ----
        LinearLayout y = tarjeta(raiz, "YouTube");
        LinearLayout f = fila();
        Button bYt = boton("▶️ Abrir YouTube", v -> abrirYouTube());
        bYt.setBackground(fondoBoton(ROJO_YT));
        f.addView(bYt, peso());
        f.addView(boton("🔊 Volumen al máximo", v -> volumenMax()), peso());
        y.addView(f);
        y.addView(texto("Anuncios: ninguna app puede quitarle los anuncios a la app oficial de YouTube. "
                + "La forma sin anuncios es YouTube Premium. Volumen+ solo mejora cómo suena.", 13, SUAVE));
        y.addView(texto("Para que Xiaomi no apague el refuerzo: Ajustes → Aplicaciones → Volumen+ → Ahorro de batería: "
                + "«Sin restricciones» e «Inicio automático» activado.", 13, SUAVE));
        Button bBat = boton("🔋 Abrir ajustes de Volumen+", v -> abrirAjustesApp());
        y.addView(bBat);

        // ---- música en alta calidad ----
        LinearLayout mu = tarjeta(raiz, "🎵 Música en alta calidad");
        mu.addView(texto("El turbo de Volumen+ suena en todo el teléfono: también en estas apps. "
                + "Toca para abrir; si no la tienes, te lleva a instalarla.", 13, SUAVE));
        for (String[] sv2 : SERVICIOS) mu.addView(filaServicio(sv2));
        mu.addView(subtitulo("Reproductor HD (tus archivos FLAC, gratis y sin anuncios)"));
        for (String[] sv2 : REPRODUCTORES) mu.addView(filaServicio(sv2));
        mu.addView(texto("Calidad real: Radio Paradise transmite FLAC (calidad CD) gratis. Las versiones gratis de "
                + "Claro música, YouTube Music, Deezer y Spotify son comprimidas; el turbo las mejora, pero la "
                + "calidad sin pérdida (FLAC) solo llega con Radio Paradise o con tus propios archivos.", 12, SUAVE));

        // ---- actualización y guardián ----
        LinearLayout a = tarjeta(raiz, "App");
        bActualizar = boton("⬆️ Buscar actualización", v -> actualizar(true));
        a.addView(bActualizar);
        tActualizar = texto("", 13, SUAVE);
        a.addView(tActualizar);
        tGuardian = texto("🛡 Revisando la app…", 13, SUAVE);
        tGuardian.setPadding(0, dp(10), 0, 0);
        a.addView(tGuardian);
        LinearLayout g = fila();
        g.addView(boton("🛡 Ver informe", v -> verInforme()), peso());
        bSeguro = boton("Salir de modo seguro", v -> { Guardian.salirDeModoSeguro(this); avisar("Modo seguro apagado"); revisarEnSegundoPlano("saliste del modo seguro"); enviar(MotorService.A_INICIAR); });
        bSeguro.setVisibility(View.GONE);
        g.addView(bSeguro, peso());
        a.addView(g);
        return sv;
    }

    private void pintarPotencia() {
        int n = aj.nivel();
        String extra = n > Ajustes.NORMAL ? "  🔥 LÍMITE" : n >= 8 ? "  (fuerte)" : n == 0 ? "  (solo ecualizador)" : "";
        tPotencia.setText("Potencia: " + n + " de " + Ajustes.NIVELES + extra);
        tPotencia.setTextColor(n > Ajustes.NORMAL ? ROJO_YT : TEXTO);
    }

    private void pintarModos() {
        modos.removeAllViews();
        String[] desc = {
                "Suena como un turbo: golpe de bajo, voces que rajan y brillo justo. Para champeta, vallenato y salsa.",
                "Bajo firme, voces al frente y agudos suaves. Para todo.",
                "Para noticias, podcasts y karaoke: las voces bien claras.",
                "Más golpe para vallenato, reggaetón y champeta, sin aturdir.",
        };
        for (int i = 0; i < Ajustes.MODOS.length; i++) {
            final int m = i;
            boolean sel = aj.modo() == m;
            Button b = boton((sel ? "✅ " : "") + Ajustes.MODOS[m], v -> { aj.setModo(m); pintarModos(); aplicar(); });
            b.setBackground(fondoBoton(sel ? ACENTO : BOTON));
            b.setTextColor(sel ? FONDO : TEXTO);
            b.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(46)));
            modos.addView(b);
            TextView t = texto(desc[m], 12, SUAVE);
            t.setPadding(dp(8), dp(2), 0, dp(8));
            modos.addView(t);
        }
    }

    private void pintarEquipos() {
        equipos.removeAllViews();
        for (int i = 0; i < Ajustes.EQUIPOS.length; i++) {
            final int e = i;
            boolean sel = aj.equipo() == e;
            Button b = boton(Ajustes.EQUIPOS[e], v -> { aj.setEquipo(e); pintarEquipos(); aplicar(); });
            b.setBackground(fondoBoton(sel ? ACENTO : BOTON));
            b.setTextColor(sel ? FONDO : TEXTO);
            equipos.addView(b);
        }
    }

    private void pintarEstado() {
        MotorService m = MotorService.yo;
        String t;
        int color = SUAVE;
        if (!aj.activo()) { t = "⏸ Apagado: YouTube suena normal."; }
        else if (m == null) { t = "⏳ Arrancando el refuerzo…"; }
        else if (!m.conectado()) {
            t = "⚠️ El teléfono no dejó poner el refuerzo todavía. Abre YouTube y pon un video: se conecta solo.";
            color = ALERTA;
        } else {
            t = (m.salidaGeneral() ? "✅ Activo en todo el teléfono (YouTube incluido)" : "✅ Activo en " + m.otrasApps() + " app(s)")
                    + "\n🎧 Suena por: " + m.equipoDetectado()
                    + "\n🔊 Refuerzo ahora: +" + String.format(Locale.US, "%.1f", m.refuerzo()) + " dB"
                    + (m.volumen() > 0.8f && m.refuerzo() < 10f ? " (el celular baja un poco a todo volumen)" : "");
            color = ACENTO;
        }
        if (!t.equals(tEstado.getText().toString())) { tEstado.setText(t); tEstado.setTextColor(color); }
    }

    private void aplicar() {
        enviar(MotorService.A_APLICAR);
        h.postDelayed(this::pintarEstado, 300);
    }

    private void enviar(String accion) {
        Intent i = new Intent(this, MotorService.class).setAction(accion);
        try { startForegroundService(i); } catch (Throwable t) { avisar("No se pudo arrancar el refuerzo: " + t.getMessage()); }
    }

    private void abrirYouTube() {
        Intent i = getPackageManager().getLaunchIntentForPackage("com.google.android.youtube");
        if (i == null) i = new Intent(Intent.ACTION_VIEW, Uri.parse("https://m.youtube.com"));
        try { startActivity(i); } catch (Exception e) { avisar("No se encontró YouTube"); }
    }

    // {nombre, paquete Android (o vacío), página web, búsqueda en Play Store, nota}
    private static final String[][] SERVICIOS = {
            {"🎧 Claro música", "", "https://www.claromusica.com", "Claro música", "App gratis · el plan ilimitado es de pago"},
            {"📻 Radio Paradise (FLAC)", "", "https://radioparadise.com", "Radio Paradise", "Gratis, sin anuncios, calidad CD"},
            {"🎶 YouTube Music", "com.google.android.apps.youtube.music", "https://music.youtube.com", "YouTube Music", "Gratis con anuncios"},
            {"💜 Deezer", "deezer.android.app", "https://www.deezer.com", "Deezer", "Gratis con anuncios"},
            {"💚 Spotify", "com.spotify.music", "https://open.spotify.com", "Spotify", "Gratis con anuncios"},
            {"☁️ SoundCloud", "com.soundcloud.android", "https://soundcloud.com", "SoundCloud", "Gratis"},
    };
    private static final String[][] REPRODUCTORES = {
            {"🦊 foobar2000", "com.foobar2000.foobar2000", "", "foobar2000", "FLAC, WAV, ALAC · gratis"},
            {"🔶 VLC", "org.videolan.vlc", "", "VLC", "Lee casi todo · gratis"},
            {"🎼 Musicolet", "in.krosbits.musicolet", "", "Musicolet", "Sin anuncios, sin internet"},
    };

    private LinearLayout filaServicio(String[] d) {
        LinearLayout f = fila();
        f.setPadding(0, dp(4), 0, dp(4));
        Button b = boton(d[0], v -> abrirServicio(d));
        f.addView(b, peso());
        TextView t = texto(d[4], 12, SUAVE);
        t.setPadding(dp(8), 0, 0, 0);
        t.setGravity(Gravity.CENTER_VERTICAL);
        f.addView(t, peso());
        return f;
    }

    private boolean instalada(String paquete) {
        if (paquete.isEmpty()) return false;
        try { getPackageManager().getPackageInfo(paquete, 0); return true; } catch (Exception e) { return false; }
    }

    /** Abre la app si está; si no, la página web (que también abre la app si el teléfono la tiene) o la tienda. */
    private void abrirServicio(String[] d) {
        String paq = d[1], web = d[2], busca = d[3];
        Intent i = paq.isEmpty() ? null : getPackageManager().getLaunchIntentForPackage(paq);
        if (i != null) { try { startActivity(i); return; } catch (Exception ignored) {} }
        if (!paq.isEmpty() && !instalada(paq)) {
            new AlertDialog.Builder(this).setTitle(d[0].replaceAll("^\\S+ ", ""))
                    .setMessage("No está instalada. ¿La instalas desde Play Store" + (web.isEmpty() ? "?" : " o la abres en la web?"))
                    .setPositiveButton("Instalar", (x, y) -> tienda("market://details?id=" + paq, "https://play.google.com/store/apps/details?id=" + paq))
                    .setNegativeButton(web.isEmpty() ? "Cancelar" : "Abrir web", (x, y) -> { if (!web.isEmpty()) verWeb(web); })
                    .show();
            return;
        }
        if (!web.isEmpty()) {
            new AlertDialog.Builder(this).setTitle(d[0].replaceAll("^\\S+ ", ""))
                    .setMessage("Ábrelo en la web, o instala la app para mejor calidad y reproducción con pantalla apagada.")
                    .setPositiveButton("Abrir", (x, y) -> verWeb(web))
                    .setNegativeButton("Instalar app", (x, y) -> tienda("market://search?q=" + Uri.encode(busca) + "&c=apps",
                            "https://play.google.com/store/search?q=" + Uri.encode(busca) + "&c=apps"))
                    .show();
        }
    }

    private void verWeb(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { avisar("No se pudo abrir " + url); }
    }

    private void tienda(String market, String web) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(market))); }
        catch (Exception e) { verWeb(web); }
    }

    private void volumenMax() {
        AudioManager a = (AudioManager) getSystemService(AUDIO_SERVICE);
        if (a == null) return;
        a.setStreamVolume(AudioManager.STREAM_MUSIC, a.getStreamMaxVolume(AudioManager.STREAM_MUSIC), AudioManager.FLAG_SHOW_UI);
    }

    private void abrirAjustesApp() {
        try {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        } catch (Exception e) { avisar("Abre Ajustes → Aplicaciones → Volumen+"); }
    }

    // ---------- actualizaciones ----------
    private void actualizar(boolean manual) {
        if (nueva != null && manual) { instalarNueva(); return; }
        if (manual) { tActualizar.setText("⬆️ Buscando versión nueva…"); tActualizar.setTextColor(SUAVE); }
        new Thread(() -> {
            Actualizador.Info i = null;
            String m;
            try {
                i = Actualizador.buscar(this);
                m = i == null ? "✅ Tienes la última versión (" + Actualizador.nombreActual(this) + ")."
                        : "🆕 Hay una versión nueva: " + i.nombre + ". Toca «Instalar» y queda encima, sin perder tus ajustes.";
            } catch (Exception e) {
                m = "⬆️ No se pudo revisar ahora (" + e.getMessage() + "). Revisa el internet.";
            }
            final Actualizador.Info f = i;
            final String msj = m;
            runOnUiThread(() -> {
                nueva = f;
                if (manual || f != null) { tActualizar.setText(msj); tActualizar.setTextColor(f != null ? ACENTO : SUAVE); }
                bActualizar.setText(f != null ? "⬆️ Instalar " + f.nombre : "⬆️ Buscar actualización");
            });
        }, "VolumenPlus-actualizar").start();
    }

    private void instalarNueva() {
        if (!Actualizador.puedeInstalar(this)) {
            avisar("Activa «Permitir de esta fuente» para Volumen+ y vuelve a tocar Instalar.");
            Actualizador.pedirPermiso(this);
            return;
        }
        final Actualizador.Info i = nueva;
        bActualizar.setEnabled(false);
        tActualizar.setText("⬇️ Descargando " + i.nombre + "…");
        new Thread(() -> {
            String r = Actualizador.descargarEInstalar(this, i, p -> runOnUiThread(() ->
                    tActualizar.setText("⬇️ Descargando " + i.nombre + (p >= 0 ? ": " + p + " %" : "…"))));
            runOnUiThread(() -> {
                bActualizar.setEnabled(true);
                tActualizar.setText(r.isEmpty() ? "📲 Confirma la instalación en la ventana de Android." : r);
                tActualizar.setTextColor(r.isEmpty() ? ACENTO : ALERTA);
            });
        }, "VolumenPlus-instalar").start();
    }

    // ---------- guardián ----------
    private View pantallaNoOficial() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setBackgroundColor(FONDO);
        l.setPadding(dp(24), dp(60), dp(24), dp(24));
        TextView t = texto("🚫 Copia no oficial", 24, ALERTA);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        l.addView(t);
        l.addView(texto("Esta copia de Volumen+ fue modificada o no viene de la Central de Luis, así que no se abre "
                + "para proteger tu teléfono. Desinstálala e instala la versión oficial desde la Central.", 16, TEXTO));
        return l;
    }

    private void revisarEnSegundoPlano(String motivo) {
        new Thread(() -> {
            Guardian.Informe inf = Guardian.revisar(this, motivo);
            runOnUiThread(() -> {
                if (tGuardian == null) return;
                tGuardian.setText(inf.resumen());
                tGuardian.setTextColor(inf.fallas > 0 || inf.modoSeguro ? ALERTA : inf.reparados > 0 ? ACENTO : SUAVE);
                bSeguro.setVisibility(inf.modoSeguro ? View.VISIBLE : View.GONE);
            });
        }).start();
    }

    private void verInforme() {
        String inf = Guardian.ultimoInforme(this);
        String fallo = Guardian.ultimoFallo(this);
        String buena = Guardian.versionBuena(this);
        final String todo = inf + (buena.isEmpty() ? "" : "\nÚltima versión buena guardada: " + buena + "\n")
                + (fallo.isEmpty() ? "" : "\nÚltimo cierre inesperado:\n" + fallo);
        TextView t = texto(todo.isEmpty() ? "Aún no hay informe." : todo, 13, TEXTO);
        t.setPadding(dp(18), dp(12), dp(18), dp(12));
        t.setTextIsSelectable(true);
        ScrollView sv = new ScrollView(this);
        sv.addView(t);
        new AlertDialog.Builder(this)
                .setTitle("🛡 Informe del guardián")
                .setView(sv)
                .setPositiveButton("Copiar para Claude", (d, w) -> {
                    android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("Informe Volumen+", todo));
                    avisar("Copiado: pégalo en el chat con Claude para arreglarlo");
                })
                .setNegativeButton("Cerrar", null)
                .show();
    }

    // ---------- piezas de pantalla ----------
    private void avisar(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }

    private LinearLayout tarjeta(LinearLayout raiz, String titulo) {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setPadding(dp(16), dp(14), dp(16), dp(16));
        GradientDrawable g = new GradientDrawable();
        g.setColor(TARJETA);
        g.setCornerRadius(dp(16));
        c.setBackground(g);
        TextView t = texto(titulo, 19, ACENTO);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, 0, 0, dp(8));
        c.addView(t);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(14);
        raiz.addView(c, lp);
        return c;
    }

    private TextView subtitulo(String s) {
        TextView t = texto(s, 14, TEXTO);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, dp(12), 0, dp(4));
        return t;
    }

    private TextView texto(String s, int sp, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setLineSpacing(dp(2), 1f);
        return t;
    }

    private Button boton(String s, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextColor(TEXTO);
        b.setTextSize(15);
        b.setBackground(fondoBoton(BOTON));
        b.setOnClickListener(l);
        b.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(46));
        lp.setMargins(dp(4), dp(6), dp(4), dp(6));
        b.setLayoutParams(lp);
        b.setPadding(dp(14), 0, dp(14), 0);
        return b;
    }

    private GradientDrawable fondoBoton(int color) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(23));
        return g;
    }

    private Switch interruptor(String s, boolean on, Cambio c) {
        Switch w = new Switch(this);
        w.setText(s);
        w.setTextColor(TEXTO);
        w.setTextSize(16);
        w.setChecked(on);
        w.setPadding(0, dp(10), 0, dp(4));
        w.setOnCheckedChangeListener((b, v) -> c.cambio(v));
        return w;
    }

    private LinearLayout fila() {
        LinearLayout f = new LinearLayout(this);
        f.setOrientation(LinearLayout.HORIZONTAL);
        return f;
    }

    private LinearLayout.LayoutParams peso() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(48), 1f);
        lp.setMargins(dp(4), dp(6), dp(4), dp(6));
        return lp;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private interface Cambio { void cambio(boolean v); }

    private abstract static class Barra implements SeekBar.OnSeekBarChangeListener {
        @Override public void onProgressChanged(SeekBar s, int p, boolean u) { }
        @Override public void onStartTrackingTouch(SeekBar s) { }
        @Override public void onStopTrackingTouch(SeekBar s) { }
    }
}
