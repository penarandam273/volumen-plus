package com.luis.volumenplus;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.audiofx.AudioEffect;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Volumen+ 2.1: refuerzo de sonido para YouTube (y todo el teléfono). Ya no hay reproductor.
 *
 * - Pone el ecualizador + refuerzo en la salida general (sesión 0), que es por donde suena YouTube.
 * - Solo si la salida general no acepta efectos, los pone en cada app que lo permita. NUNCA en las dos a la vez:
 *   en la 2.0.22 YouTube podía recibir el refuerzo dos veces, el limitador se pasaba y el sonido "se callaba" un momento.
 * - Escucha el volumen del teléfono: cerca del máximo baja un poco el refuerzo y el bajo para que no se distorsione.
 * - No pide el foco de audio ni tiene sesión de medios: nunca pausa ni interrumpe a YouTube.
 */
public class MotorService extends Service {

    private static final String TAG = "VolumenPlus";
    public static final String A_INICIAR = "iniciar";
    public static final String A_APLICAR = "aplicar";
    public static final String A_APAGAR = "apagar";
    private static final String CANAL = "refuerzo";
    private static final int NOTIF = 7;

    public static volatile MotorService yo;

    private Ajustes aj;
    private AudioManager am;
    private Cadena global;
    private final Map<Integer, Cadena> otras = new HashMap<>();
    private final Handler h = new Handler(Looper.getMainLooper());
    private boolean receptores = false;
    private String equipoDetectado = "";
    private int equipoUsado = 1;
    private float volumenUsado = 0f;
    private float refuerzoUsado = 0f;

    // Apps que abren su propia salida y avisan (solo se usan si la salida general no acepta efectos)
    private final BroadcastReceiver sesiones = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            int s = i.getIntExtra(AudioEffect.EXTRA_AUDIO_SESSION, -1);
            if (s <= 0) return;
            if (AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION.equals(i.getAction())) {
                if (global != null || otras.containsKey(s)) return;
                Cadena k = new Cadena(s);
                if (k.funciona()) { otras.put(s, k); aplicarTodo(); } else k.liberar();
            } else if (AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION.equals(i.getAction())) {
                Cadena k = otras.remove(s);
                if (k != null) k.liberar();
            }
        }
    };

    // Cambió el volumen del teléfono: se recalcula (con una pequeña espera para no reajustar en cada paso)
    private final BroadcastReceiver volumen = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            h.removeCallbacks(reaplicar);
            h.postDelayed(reaplicar, 250);
        }
    };

    private final Runnable reaplicar = this::aplicarTodo;

    private final AudioDeviceCallback cambioEquipo = new AudioDeviceCallback() {
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] d) { h.postDelayed(reaplicar, 400); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] d) { h.postDelayed(reaplicar, 400); }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        yo = this;
        aj = new Ajustes(this);
        am = (AudioManager) getSystemService(AUDIO_SERVICE);
        crearCanal();
        conectarGlobal();
        IntentFilter f = new IntentFilter();
        f.addAction(AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION);
        f.addAction(AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION);
        IntentFilter fv = new IntentFilter("android.media.VOLUME_CHANGED_ACTION");
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(sesiones, f, Context.RECEIVER_EXPORTED);
            registerReceiver(volumen, fv, Context.RECEIVER_EXPORTED);
        } else {
            registerReceiver(sesiones, f);
            registerReceiver(volumen, fv);
        }
        receptores = true;
        try { am.registerAudioDeviceCallback(cambioEquipo, h); } catch (Throwable ignored) { }
    }

    private void conectarGlobal() {
        if (global != null || Guardian.modoSeguro(this)) return;
        Cadena g = new Cadena(0);
        if (g.funciona()) {
            global = g;
            // con la salida general funcionando, las de cada app sobran (evita el doble refuerzo)
            for (Cadena k : otras.values()) k.liberar();
            otras.clear();
        } else g.liberar();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        notificar(); // Android exige la notificación enseguida
        String a = intent != null && intent.getAction() != null ? intent.getAction() : A_INICIAR;
        if (A_APAGAR.equals(a)) {
            aj.setActivo(false);
            aplicarTodo();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        conectarGlobal();
        aplicarTodo();
        notificar();
        return START_STICKY;
    }

    /** Aplica la curva y el refuerzo actuales a la salida general (o a cada app si no hay salida general). */
    public void aplicarTodo() {
        if (aj == null) return;
        equipoUsado = equipoActual();
        volumenUsado = volumenTelefono();
        int[] r = Ajustes.calcular(aj.modo(), equipoUsado, aj.nivel(), volumenUsado);
        int[] bandas = java.util.Arrays.copyOf(r, 10);
        refuerzoUsado = r[10] / 10f;
        float techo = r[11] / 10f;
        boolean on = aj.activo();
        if (global != null) global.aplicar(on, refuerzoUsado, bandas, techo);
        for (Cadena k : otras.values()) k.aplicar(on, refuerzoUsado, bandas, techo);
    }

    private float volumenTelefono() {
        try {
            int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            return max > 0 ? am.getStreamVolume(AudioManager.STREAM_MUSIC) / (float) max : 0f;
        } catch (Throwable t) { return 0f; }
    }

    /** Equipo en uso: el elegido, o el que se detecta si está en Automático. */
    public int equipoActual() {
        int e = aj.equipo();
        if (e != 0) { equipoDetectado = Ajustes.EQUIPOS[e]; return e; }
        int r = 1;
        equipoDetectado = "parlante del celular";
        try {
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                int t = d.getType();
                String nombre = String.valueOf(d.getProductName());
                if (t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) {
                    String n = nombre.toLowerCase(Locale.ROOT);
                    boolean carro = n.contains("car") || n.contains("auto") || n.contains("coche") || n.contains("sync")
                            || n.contains("vehic") || n.contains("radio") || n.contains("pioneer") || n.contains("kenwood");
                    boolean audif = n.contains("bud") || n.contains("pods") || n.contains("headphone") || n.contains("auricular")
                            || n.contains("audifono") || n.contains("wh-") || n.contains("wf-") || n.contains("earphone");
                    equipoDetectado = nombre + (carro ? " (carro)" : audif ? " (audífonos)" : " (parlante Bluetooth)");
                    return carro ? 4 : audif ? 2 : 3;
                }
                if (t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_WIRED_HEADSET
                        || t == AudioDeviceInfo.TYPE_USB_HEADSET) {
                    r = 2; equipoDetectado = "audífonos con cable";
                }
                if (t == AudioDeviceInfo.TYPE_HDMI && r == 1) { r = 6; equipoDetectado = "televisor (HDMI)"; }
            }
        } catch (Throwable ignored) { }
        return r;
    }

    // ---------- lo que la pantalla consulta ----------
    public boolean conectado() { return global != null || !otras.isEmpty(); }
    public boolean salidaGeneral() { return global != null; }
    public int otrasApps() { return otras.size(); }
    public String motor() { return global != null ? global.motor() : otras.isEmpty() ? "Sin efectos" : "Por app (" + otras.size() + ")"; }
    public String equipoDetectado() { return equipoDetectado; }
    public float refuerzo() { return refuerzoUsado; }
    public float volumen() { return volumenUsado; }

    // ---------- notificación ----------
    private void crearCanal() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel c = new NotificationChannel(CANAL, "Refuerzo de sonido", NotificationManager.IMPORTANCE_LOW);
        c.setShowBadge(false);
        nm.createNotificationChannel(c);
    }

    private void notificar() {
        PendingIntent abrir = PendingIntent.getActivity(this, 1, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent apagar = PendingIntent.getService(this, 2, new Intent(this, MotorService.class).setAction(A_APAGAR), PendingIntent.FLAG_IMMUTABLE);
        String sub = aj != null && aj.activo()
                ? Ajustes.MODOS[aj.modo()] + " · potencia " + aj.nivel() + "/10"
                : "Apagado";
        Notification n = new Notification.Builder(this, CANAL)
                .setSmallIcon(android.R.drawable.ic_lock_silent_mode_off)
                .setContentTitle("Volumen+ para YouTube")
                .setContentText(sub)
                .setContentIntent(abrir)
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(null, "Apagar", apagar).build())
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTIF, n);
        } catch (Throwable t) {
            Log.w(TAG, "No se pudo mostrar la notificación", t);
        }
    }

    @Override
    public void onDestroy() {
        yo = null;
        h.removeCallbacksAndMessages(null);
        try { am.unregisterAudioDeviceCallback(cambioEquipo); } catch (Throwable ignored) { }
        if (receptores) {
            try { unregisterReceiver(sesiones); } catch (Throwable ignored) { }
            try { unregisterReceiver(volumen); } catch (Throwable ignored) { }
            receptores = false;
        }
        if (global != null) global.liberar();
        for (Cadena k : otras.values()) k.liberar();
        otras.clear();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
