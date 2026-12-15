// Volumen+ PC — la misma curva turbo de la app del teléfono (Ajustes.calcular), adaptada al PC.
// 1.1: curva turbo sin brillo de más y sonoridad objetivo (LUFS) para el motor profesional.
// La usan el panel (para mostrar los números) y la página de audio (para sonar).
'use strict';
(function (global) {
  const CENTROS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const NIVELES = 12, NORMAL = 10;

  const MODOS = ['Turbo (picó)', 'Potente y armónico', 'Voces claras', 'Bajo fuerte'];
  // 1.1: graves 60-125 Hz con golpe moderado, se quita el "barro" de 250-400 Hz, presencia en 2-4 kHz
  // y nada de brillo extra arriba de 8 kHz (a Luis no le gustó el sonido con demasiado brillo).
  const MODO_BANDAS = [
    [0, 5, 4, -2, -1, 0, 2, 2, -1, -2],  // turbo / picó
    [0, 3, 3, -1, -1, 0, 1, 1, -2, -3],  // potente y armónico
    [-2, 0, 1, -1, -1, 1, 3, 1, -1, -2], // voces claras
    [1, 5, 5, 0, -2, -1, 0, 0, -2, -3],  // bajo fuerte
  ];
  const MODO_DESC = [
    'Golpe de bajo, voces que rajan y sin brillo de más. Champeta, vallenato, salsa.',
    'Bajo firme, voces al frente y agudos suaves. Para todo.',
    'Noticias, podcasts y karaoke: voces bien claras.',
    'Más golpe para vallenato, reggaetón y champeta.',
  ];

  // Equipos del PC. Los parlantes del portátil no dan sub-bajo: pedírselo solo los hace vibrar.
  const EQUIPOS = ['Parlantes del PC', 'Audífonos', 'Parlante Bluetooth', 'Equipo de sonido / TV'];
  const CURVA_EQUIPO = [
    [-9, -6, -1, 2, 1, 0, 0, 0, 0, 0],
    [1, 1, 0, 0, 0, 0, 0, 0, -1, -1],
    [-2, 1, 1, 0, -1, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ];
  const TOPE_EQUIPO = [12, 6, 14, 10];      // refuerzo máximo con el nivel en 10 (dB)
  const CORTE_GRAVES = [70, 20, 35, 22];    // filtro de sub-bajo (Hz): lo que el equipo no puede dar
  // Motor profesional (1.1): sonoridad de salida (LUFS) con la potencia en 10. YouTube entrega -14 LUFS.
  // Más arriba de esto el limitador tendría que apretar tanto que el sonido "bombea" o se calla.
  const SONORIDAD_EQUIPO = [-10.5, -13, -9.5, -10];
  const SONORIDAD_MIN = -16;                // potencia 0 → 1: arranca aquí
  const externo = e => e >= 2;

  /**
   * @param a {modo, equipo, nivel, dolby}
   * @returns {bandas:number[10], refuerzo:dB, techo:dB, techoSalida:dBTP, corte:Hz, sonoridad:LUFS|null}
   */
  function calcular(a) {
    const modo = Math.max(0, Math.min(MODOS.length - 1, a.modo | 0));
    const equipo = Math.max(0, Math.min(EQUIPOS.length - 1, a.equipo | 0));
    const nivel = Math.max(0, Math.min(NIVELES, a.nivel | 0));
    const m = MODO_BANDAS[modo], e = CURVA_EQUIPO[equipo];
    // En audífonos nunca se pasa del nivel normal (cuida el oído).
    const limite = equipo === 1 ? 0 : Math.max(0, nivel - NORMAL);
    // Con Dolby encendido: Dolby ya pone su propio refuerzo de bajo y su espacialidad. Se le deja
    // espacio (bajo profundo -2 dB, techo 2 dB más bajo y salida a -2 dBFS) para que no se sature su entrada.
    const dolby = !!a.dolby;
    const bandas = [];
    for (let i = 0; i < 10; i++) {
      let v = m[i] + e[i];
      if (i <= 2) v -= limite + (dolby ? 2 : 0);
      bandas.push(Math.max(-12, Math.min(9, Math.round(v))));
    }
    const pico = Math.max(0, ...bandas);
    const techo = (externo(equipo) ? 16 : 14) + 2 * limite - (dolby ? 2 : 0);
    const maximo = Math.min(TOPE_EQUIPO[equipo] + 2 * limite - (dolby ? 2 : 0), techo - pico);
    const parte = Math.min(nivel, NORMAL) / NORMAL;
    const refuerzo = Math.max(0, limite > 0 ? maximo : maximo * parte);
    // Sonoridad objetivo del motor profesional. Potencia 0 = solo ecualizador (sin normalizar).
    // En el LÍMITE (11 y 12) sube 0,75 dB por nivel. Con Dolby 1 dB menos: Dolby suma su propio refuerzo.
    let sonoridad = null;
    if (nivel > 0) {
      sonoridad = SONORIDAD_MIN + (SONORIDAD_EQUIPO[equipo] - SONORIDAD_MIN) * parte + 0.75 * limite - (dolby ? 1 : 0);
      sonoridad = Math.round(sonoridad * 10) / 10;
    }
    return { bandas, refuerzo, techo, techoSalida: dolby ? -2 : -1, corte: CORTE_GRAVES[equipo], sonoridad };
  }

  global.VP = { CENTROS, NIVELES, NORMAL, MODOS, MODO_DESC, EQUIPOS, calcular, VERSION: '1.1.0',
    DEFECTO: { modo: 0, equipo: 0, nivel: 10, dolby: true } };
})(typeof self !== 'undefined' ? self : this);
