// Volumen+ PC — servicio de la extensión: abre la página de audio y lleva la cuenta de las pestañas con turbo.
'use strict';
importScripts('motor.js');

async function ajustes() {
  const r = await chrome.storage.local.get('ajustes');
  return Object.assign({}, VP.DEFECTO, r.ajustes || {});
}

async function asegurarFondo() {
  const hay = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (hay.length) return;
  await chrome.offscreen.createDocument({
    url: 'fondo.html',
    reasons: ['USER_MEDIA'],
    justification: 'Procesar el sonido de la pestaña (ecualizador y refuerzo turbo).',
  });
}

const alFondo = m => chrome.runtime.sendMessage(Object.assign({ para: 'fondo' }, m));

async function marcar(tabId, on) {
  try {
    await chrome.action.setBadgeText({ tabId, text: on ? 'ON' : '' });
    if (on) await chrome.action.setBadgeBackgroundColor({ tabId, color: '#0ea5e9' });
  } catch (e) { /* la pestaña ya no existe */ }
}

chrome.runtime.onMessage.addListener((m, _remitente, responder) => {
  if (!m || m.para !== 'servicio') return;
  (async () => {
    switch (m.tipo) {
      case 'capturar': {
        await asegurarFondo();
        await alFondo({ tipo: 'ajustes', ajustes: await ajustes() });
        const r = await alFondo({ tipo: 'capturar', tabId: m.tabId, streamId: m.streamId });
        if (r && r.ok) await marcar(m.tabId, true);
        return r;
      }
      case 'soltar': {
        await alFondo({ tipo: 'soltar', tabId: m.tabId }).catch(() => {});
        await marcar(m.tabId, false);
        return { ok: true };
      }
      case 'ajustes': {
        await chrome.storage.local.set({ ajustes: m.ajustes });
        const hay = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
        if (hay.length) return alFondo({ tipo: 'ajustes', ajustes: m.ajustes });
        return { ok: true, info: VP.calcular(m.ajustes) };
      }
      case 'estado': {
        const hay = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
        if (!hay.length) return { ok: true, activas: [], medida: {} };
        return alFondo({ tipo: 'estado' });
      }
      case 'soltada': await marcar(m.tabId, false); return { ok: true };
    }
    return { ok: false };
  })().then(responder, e => responder({ ok: false, error: String(e && e.message || e) }));
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => { alFondo({ tipo: 'soltar', tabId }).catch(() => {}); });
