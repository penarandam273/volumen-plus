// Volumen+ PC — app de escritorio (se abre con el acceso directo, en una ventana propia de Chrome).
// Toma el sonido de la pestaña que Luis elija (YouTube, Claro música…), lo silencia en la pestaña,
// lo pasa por el motor turbo profesional y lo devuelve por el parlante predeterminado de Windows
// (modo compartido), donde Dolby lo procesa como cualquier sonido del PC.
'use strict';
const $ = s => document.querySelector(s);
const MUSICA = [
  ['▶️ YouTube', 'https://www.youtube.com', 'Gratis con anuncios'],
  ['🎶 YouTube Music', 'https://music.youtube.com', 'Gratis con anuncios'],
  ['🎧 Claro música', 'https://www.claromusica.com', 'App gratis · el plan ilimitado es de pago'],
  ['📻 Radio Paradise (FLAC)', 'https://radioparadise.com', 'Gratis, sin anuncios. En su reproductor elige calidad FLAC'],
  ['💜 Deezer', 'https://www.deezer.com', 'Gratis con anuncios'],
  ['💚 Spotify', 'https://open.spotify.com', 'Gratis con anuncios'],
  ['☁️ SoundCloud', 'https://soundcloud.com', 'Gratis'],
];
const CLAVE = 'volumen-plus-pc-ajustes';
const PC = window.VP_ESTADO_PC || null;          // lo escribe iniciar-volumen.ps1 al abrir la app

let aj = Object.assign({}, VP.DEFECTO);
try { Object.assign(aj, JSON.parse(localStorage.getItem(CLAVE) || '{}')); } catch (e) {}
if (localStorage.getItem(CLAVE) === null && PC) aj.dolby = !!PC.dolby;   // primera vez: según lo detectado

let ctx = null, stream = null, cadena = null, activa = false;

function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(aj)); } catch (e) {}
  const info = cadena ? cadena.aplicar(aj) : VP.calcular(aj);
  pintar(info);
}

function boton(html, al, sel) {
  const b = document.createElement('button');
  b.innerHTML = html; b.addEventListener('click', al);
  if (sel) { b.classList.add('sel'); b.setAttribute('aria-pressed', 'true'); }
  return b;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function pintar(info) {
  info = info || VP.calcular(aj);
  $('#nivel').value = aj.nivel;
  $('#nivelTxt').textContent = aj.nivel;
  $('#nivelTxt').style.color = aj.nivel > VP.NORMAL ? '#f87171' : '';
  $('#nivelNota').textContent = (info.sonoridad === null ? 'Solo ecualizador (sin normalizar)' : 'Sonoridad ' + info.sonoridad.toFixed(1) + ' LUFS (YouTube: -14)')
    + ' · techo ' + info.techoSalida + ' dBTP'
    + (aj.nivel > VP.NORMAL ? ' · 🔥 LÍMITE' : '')
    + (aj.equipo === 1 && aj.nivel > VP.NORMAL ? ' · en audífonos no pasa del 10 (cuida el oído)' : '');
  const modos = $('#modos'); modos.innerHTML = '';
  VP.MODOS.forEach((n, i) => modos.appendChild(boton(esc(n) + '<small>' + esc(VP.MODO_DESC[i]) + '</small>', () => { aj.modo = i; guardar(); }, aj.modo === i)));
  const eq = $('#equipos'); eq.innerHTML = '';
  VP.EQUIPOS.forEach((n, i) => eq.appendChild(boton(esc(n), () => { aj.equipo = i; guardar(); }, aj.equipo === i)));
  $('#dolby').checked = !!aj.dolby;
  const pos = Math.max(0, Math.min(100, (info.techoSalida + 30) / 30 * 100));
  $('#marcaTecho').style.left = pos + '%';
}

function pintarBoton(texto) {
  const b = $('#activar');
  b.textContent = activa ? '⏹ Apagar turbo' : '🔊 Activar turbo';
  b.classList.toggle('on', activa);
  if (texto) $('#estado').textContent = texto;
}

async function prepararAudio() {
  if (!ctx) ctx = new AudioContext({ latencyHint: 'balanced' });   // salida: parlante predeterminado (Dolby)
  const ok = await VPsonido.prepararMotor(ctx);
  $('#motor').textContent = ok
    ? '✅ Motor profesional listo: normalizador LUFS, compresor multibanda y limitador de pico real (techo −1 dBTP; −2 con Dolby).'
    : '⚠️ Motor básico (el navegador no cargó el profesional: ' + (ctx.__vpMotorError || '¿?') + ').';
  return ctx;
}

async function activar() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) throw new Error('Abre Volumen+ PC con el acceso directo del Escritorio (necesita Google Chrome).');
  const s = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'browser', frameRate: 1, width: 320, height: 180 },
    audio: { suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 },
    preferCurrentTab: false, selfBrowserSurface: 'exclude', systemAudio: 'exclude',
    surfaceSwitching: 'include', monitorTypeSurfaces: 'exclude',
  });
  if (!s.getAudioTracks().length) {
    s.getTracks().forEach(t => t.stop());
    throw new Error('No llegó sonido: elige una PESTAÑA de Chrome y deja marcado «Compartir también el audio de la pestaña».');
  }
  const c = await prepararAudio();
  if (c.state === 'suspended') await c.resume();
  stream = s;
  cadena = VPsonido.crearCadena(c, c.createMediaStreamSource(new MediaStream(s.getAudioTracks())), c.destination, aj);
  cadena.aplicar(aj);
  s.getTracks().forEach(t => t.addEventListener('ended', () => { if (activa) apagar('La pestaña dejó de compartirse: suena normal.'); }));
  activa = true;
}

function apagar(texto) {
  if (cadena) cadena.desconectar();
  if (stream) stream.getTracks().forEach(t => t.stop());
  cadena = null; stream = null; activa = false;
  pintarBoton(texto || 'Apagado: la pestaña suena normal.');
}

async function alternar() {
  if (ctx && ctx.state === 'suspended') ctx.resume();   // dentro del clic: Chrome deja arrancar el sonido
  try {
    if (activa) apagar();
    else { await activar(); pintarBoton('✅ Turbo activo. Puedes minimizar esta ventana: el turbo sigue.'); }
  } catch (e) {
    const msj = e && e.name === 'NotAllowedError' ? 'Cancelado. Toca de nuevo y elige la pestaña de la música.' : (e.message || String(e));
    pintarBoton('⚠️ ' + msj);
  }
}

function medir() {
  if (!cadena) { $('#barra').style.width = '0'; $('#medida').textContent = ''; return; }
  const m = cadena.medir();
  const pct = Math.max(0, Math.min(100, (m.picoDb + 30) / 30 * 100));
  $('#barra').style.width = pct + '%';
  $('#medida').textContent = 'Salida ' + (m.picoDb > -90 ? m.picoDb.toFixed(1) + ' dB' : 'en silencio')
    + (m.lufs !== undefined && m.lufs > -70 ? ' · ' + m.lufs.toFixed(1) + ' LUFS' : '')
    + ' · compresión ' + Math.abs(m.compresion).toFixed(1) + ' dB';
}

function pintarDolby() {
  const e = $('#dolbyEstado');
  if (!PC) { e.textContent = 'No se pudo revisar Dolby (abre la app con el acceso directo del Escritorio).'; return; }
  e.innerHTML = PC.dolby
    ? '✅ Dolby detectado: <b>' + esc(PC.dolbyApp || 'Dolby') + '</b>' + (PC.dolbyServicio ? ' · servicio ' + esc(PC.dolbyServicio) : '')
      + (PC.salida ? '<br>Salida: ' + esc(PC.salida) : '')
    : 'No encontré Dolby en este PC. Desmarca «Mi PC tiene Dolby».';
}

(async function iniciar() {
  $('#version').textContent = VP.VERSION || '';
  pintar(); pintarDolby();
  $('#nivel').addEventListener('input', e => { aj.nivel = +e.target.value; pintar(); });
  $('#nivel').addEventListener('change', guardar);
  $('#dolby').addEventListener('change', e => { aj.dolby = e.target.checked; guardar(); });
  $('#activar').addEventListener('click', alternar);
  for (const [n, url, nota] of MUSICA) $('#musica').appendChild(boton(esc(n) + '<small>' + esc(nota) + '</small>', () => window.open(url, '_blank')));
  await prepararAudio();          // carga el motor ya (el sonido arranca al tocar «Activar turbo»)
  setInterval(medir, 200);
})();
