// Volumen+ PC — página de audio en segundo plano (documento offscreen).
// Recibe el audio de cada pestaña activada, lo pasa por la cadena turbo y lo devuelve a los parlantes.
// Windows (y Dolby) lo procesan después, como cualquier sonido del PC.
'use strict';
let ctx = null;
let ajustes = Object.assign({}, VP.DEFECTO);
const pestanas = new Map();   // tabId -> {stream, cadena}

function contexto() {
  if (!ctx) ctx = new AudioContext({ latencyHint: 'balanced' });
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

async function capturar(tabId, streamId) {
  if (pestanas.has(tabId)) return { ok: true, ya: true };
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
    video: false,
  });
  const c = contexto();
  const cadena = VPsonido.crearCadena(c, c.createMediaStreamSource(stream), c.destination);
  const info = cadena.aplicar(ajustes);
  pestanas.set(tabId, { stream, cadena });
  stream.getAudioTracks().forEach(t => t.addEventListener('ended', () => soltar(tabId, true)));
  return { ok: true, info };
}

function soltar(tabId, sola) {
  const p = pestanas.get(tabId); if (!p) return;
  p.cadena.desconectar();
  p.stream.getTracks().forEach(t => t.stop());
  pestanas.delete(tabId);
  chrome.runtime.sendMessage({ para: 'servicio', tipo: 'soltada', tabId, sola: !!sola }).catch(() => {});
}

chrome.runtime.onMessage.addListener((m, _remitente, responder) => {
  if (!m || m.para !== 'fondo') return;
  (async () => {
    switch (m.tipo) {
      case 'capturar': return capturar(m.tabId, m.streamId);
      case 'soltar': soltar(m.tabId); return { ok: true };
      case 'ajustes': {
        ajustes = Object.assign({}, VP.DEFECTO, m.ajustes);
        let info = null;
        for (const p of pestanas.values()) info = p.cadena.aplicar(ajustes);
        return { ok: true, info };
      }
      case 'estado': {
        const medida = {};
        for (const [id, p] of pestanas) medida[id] = p.cadena.medir();
        return { ok: true, activas: [...pestanas.keys()], medida };
      }
    }
    return { ok: false };
  })().then(responder, e => responder({ ok: false, error: String(e && e.message || e) }));
  return true;
});
