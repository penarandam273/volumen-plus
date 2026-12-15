// Volumen+ PC — panel que se abre al tocar el ícono.
'use strict';
const $ = s => document.querySelector(s);
const MUSICA = [
  ['🎧 Claro música', 'https://www.claromusica.com', 'App gratis · el plan ilimitado es de pago'],
  ['📻 Radio Paradise (FLAC)', 'https://radioparadise.com', 'Gratis, sin anuncios. En su reproductor elige calidad FLAC'],
  ['▶️ YouTube', 'https://www.youtube.com', 'Gratis con anuncios'],
  ['🎶 YouTube Music', 'https://music.youtube.com', 'Gratis con anuncios'],
  ['💜 Deezer', 'https://www.deezer.com', 'Gratis con anuncios'],
  ['💚 Spotify', 'https://open.spotify.com', 'Gratis con anuncios'],
  ['☁️ SoundCloud', 'https://soundcloud.com', 'Gratis'],
];
const REPRODUCTORES = [
  ['🦊 foobar2000', 'https://www.foobar2000.org/download', 'FLAC, WAV, DSD · gratis y liviano'],
  ['🐝 MusicBee', 'https://getmusicbee.com/downloads/', 'Biblioteca bonita, FLAC · gratis'],
  ['🔶 VLC', 'https://www.videolan.org/vlc/', 'Lee casi todo · gratis'],
];

let aj = Object.assign({}, VP.DEFECTO);
let tab = null, activa = false;

async function guardar() {
  const r = await chrome.runtime.sendMessage({ para: 'servicio', tipo: 'ajustes', ajustes: aj });
  pintar(r && r.info);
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
  $('#nivelNota').textContent = (info.sonoridad === null ? 'Sin normalizar' : 'Sonoridad ' + info.sonoridad.toFixed(1) + ' LUFS (YouTube: -14)')
    + ' · techo ' + info.techoSalida + ' dBTP'
    + (aj.nivel > VP.NORMAL ? ' · 🔥 LÍMITE' : aj.nivel === 0 ? ' · solo ecualizador' : '')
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
  b.textContent = activa ? '⏹ Apagar turbo en esta pestaña' : '🔊 Activar turbo en esta pestaña';
  b.classList.toggle('on', activa);
  if (texto) $('#estado').textContent = texto;
}

const capturable = t => t && t.url && /^https?:/i.test(t.url);

async function activar() {
  if (!capturable(tab)) throw new Error('Esta pestaña no se puede reforzar. Abre una página (YouTube, tu música) y vuelve a tocar.');
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  const r = await chrome.runtime.sendMessage({ para: 'servicio', tipo: 'capturar', tabId: tab.id, streamId });
  if (!r || !r.ok) throw new Error(r && r.error || 'No se pudo activar');
  activa = true;
}

async function alternar() {
  try {
    if (activa) {
      await chrome.runtime.sendMessage({ para: 'servicio', tipo: 'soltar', tabId: tab.id });
      activa = false; pintarBoton('Apagado en esta pestaña: suena normal.');
    } else {
      await activar();
      pintarBoton('✅ Turbo activo en esta pestaña. Puedes cerrar este panel.');
    }
  } catch (e) { pintarBoton('⚠️ ' + (e.message || e)); }
}

async function abrirMusica(url) {
  try {
    if (!activa && capturable(tab)) await activar();   // el turbo sigue al cambiar de página en la misma pestaña
    await chrome.tabs.update(tab.id, { url });
    pintarBoton(activa ? '✅ Abriendo con turbo…' : 'Abriendo… cuando cargue, toca «Activar turbo».');
  } catch (e) {
    await chrome.tabs.update(tab.id, { url });
    pintarBoton('Abriendo… cuando cargue, toca «Activar turbo».');
  }
}

async function medir() {
  try {
    const r = await chrome.runtime.sendMessage({ para: 'servicio', tipo: 'estado' });
    const m = r && r.medida && r.medida[tab.id];
    const ahora = !!(r && r.activas && r.activas.includes(tab.id));
    if (ahora !== activa) { activa = ahora; pintarBoton(); }
    if (m) {
      const pct = Math.max(0, Math.min(100, (m.picoDb + 30) / 30 * 100));
      $('#barra').style.width = pct + '%';
      $('#medida').textContent = 'Salida ' + (m.picoDb > -90 ? m.picoDb.toFixed(1) + ' dB' : 'en silencio')
        + (m.lufs !== undefined && m.lufs > -70 ? ' · ' + m.lufs.toFixed(1) + ' LUFS' : '')
        + ' · compresión ' + Math.abs(m.compresion).toFixed(1) + ' dB'
        + (m.motor ? ' · motor ' + m.motor : '');
    } else { $('#barra').style.width = '0'; $('#medida').textContent = ''; }
  } catch (e) {}
}

(async function iniciar() {
  const g = await chrome.storage.local.get('ajustes');
  aj = Object.assign({}, VP.DEFECTO, g.ajustes || {});
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  pintar();
  $('#nivel').addEventListener('input', e => { aj.nivel = +e.target.value; pintar(); });
  $('#nivel').addEventListener('change', guardar);
  $('#dolby').addEventListener('change', e => { aj.dolby = e.target.checked; guardar(); });
  $('#activar').addEventListener('click', alternar);
  for (const [n, url, nota] of MUSICA) $('#musica').appendChild(boton(esc(n) + '<small>' + esc(nota) + '</small>', () => abrirMusica(url)));
  for (const [n, url, nota] of REPRODUCTORES) $('#reproductores').appendChild(boton(esc(n) + '<small>' + esc(nota) + ' · abre la página oficial</small>', () => chrome.tabs.create({ url })));
  await medir();
  pintarBoton(activa ? '✅ Turbo activo en esta pestaña.' : capturable(tab) ? 'Toca el botón para poner el turbo en esta pestaña.' : 'Abre una página con sonido (o elige una música abajo).');
  setInterval(medir, 200);
})();
