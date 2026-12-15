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

async function encender(tabId, streamId) {
  await asegurarFondo();
  await alFondo({ tipo: 'ajustes', ajustes: await ajustes() });
  const r = await alFondo({ tipo: 'capturar', tabId, streamId });
  if (r && r.ok) await marcar(tabId, true);
  return r;
}

async function apagar(tabId) {
  await alFondo({ tipo: 'soltar', tabId }).catch(() => {});
  await marcar(tabId, false);
  return { ok: true };
}

async function activas() {
  const hay = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (!hay.length) return [];
  const r = await alFondo({ tipo: 'estado' }).catch(() => null);
  return (r && r.activas) || [];
}

// Atajo de teclado (Alt+Shift+V): prende o apaga el turbo en la pestaña que está sonando, sin abrir el panel.
chrome.commands.onCommand.addListener(async (comando, tab) => {
  if (comando !== 'alternar-turbo') return;
  try {
    if (!tab) [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https?:/i.test(tab.url || '')) return;
    if ((await activas()).includes(tab.id)) return apagar(tab.id);
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    await encender(tab.id, streamId);
  } catch (e) { console.warn('Volumen+ PC:', e); }
});

chrome.runtime.onMessage.addListener((m, _remitente, responder) => {
  if (!m || m.para !== 'servicio') return;
  (async () => {
    switch (m.tipo) {
      case 'capturar': return encender(m.tabId, m.streamId);
      case 'soltar': return apagar(m.tabId);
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
