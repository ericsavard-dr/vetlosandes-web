// Voz: dictado (hablar en vez de escribir) y lectura en voz alta, con lo que trae el navegador (sin costo).
// El dictado usa SpeechRecognition (Chrome, Edge, Safari en iPhone y iPad). Si el equipo no lo tiene, el micrófono no aparece.

const Reconocedor = window.SpeechRecognition || window.webkitSpeechRecognition;
// En el programa de escritorio (Electron) y en la app de Android (Capacitor) el dictado del navegador no funciona: ahí no se muestra.
const appInstalada = /Electron/i.test(navigator.userAgent) || !!window.Capacitor?.isNativePlatform?.();
export const puedeDictar = !!Reconocedor && !appInstalada;
export const puedeHablar = 'speechSynthesis' in window;

let actual = null;
export function detenerDictado() { try { actual?.stop(); } catch { /* ya detenido */ } actual = null; }

// Dicta en un campo. alTerminar(textoFinal) se llama al parar.
export function dictar(campo, { boton, alTerminar, alParcial } = {}) {
  if (!puedeDictar) return null;
  if (actual) { const era = actual.campo === campo; detenerDictado(); if (era) return null; }
  const r = new Reconocedor();
  r.lang = 'es-CL'; r.continuous = true; r.interimResults = true;
  const base = campo ? campo.value : '';
  let final = '';
  const sep = () => (base && !/\s$/.test(base) ? ' ' : '');
  r.onresult = e => {
    let parcial = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) final += (final ? ' ' : '') + t.trim(); else parcial += t;
    }
    const texto = (final + (parcial ? ' ' + parcial : '')).trim();
    if (campo) { campo.value = base + sep() + mayuscula(texto, base); campo.dispatchEvent(new Event('input', { bubbles: true })); }
    alParcial?.(texto);
  };
  const fin = () => { boton?.classList.remove('escuchando'); if (actual === r) actual = null; alTerminar?.(final.trim()); };
  r.onend = fin;
  r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') alert('Para dictar, permite el uso del micrófono en este navegador.'); };
  r.campo = campo;
  actual = r;
  boton?.classList.add('escuchando');
  try { r.start(); } catch { fin(); }
  return r;
}
const mayuscula = (t, base) => (!base || /[.!?]\s*$/.test(base)) ? t.charAt(0).toUpperCase() + t.slice(1) : t;

const ICONO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
export const iconoMicrofono = ICONO;

// Agrega un botón de micrófono a cada campo de texto largo (textarea) y a los campos marcados con data-voz.
export function agregarMicrofonos(raiz) {
  if (!puedeDictar || !raiz) return;
  raiz.querySelectorAll('textarea, input[data-voz]').forEach(campo => {
    if (campo.dataset.conVoz || campo.disabled || campo.readOnly) return;
    campo.dataset.conVoz = '1';
    const caja = document.createElement('span'); caja.className = 'con-voz';
    campo.parentNode.insertBefore(caja, campo); caja.appendChild(campo);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mic'; b.title = 'Dictar con la voz'; b.setAttribute('aria-label', 'Dictar con la voz'); b.innerHTML = ICONO;
    b.onclick = () => { campo.focus(); dictar(campo, { boton: b }); };
    caja.appendChild(b);
  });
}

// Lee un texto en voz alta (quita el HTML). Corta lo que se estaba leyendo.
let vozEs = null;
const elegirVoz = () => {
  const vs = speechSynthesis.getVoices();
  vozEs = vs.find(v => /es[-_](CL|419|MX|US)/i.test(v.lang)) || vs.find(v => /^es/i.test(v.lang)) || null;
};
if (puedeHablar) { elegirVoz(); speechSynthesis.onvoiceschanged = elegirVoz; }
export function hablar(html) {
  if (!puedeHablar) return;
  const div = document.createElement('div'); div.innerHTML = html;
  const texto = div.textContent.replace(/\s+/g, ' ').trim();
  if (!texto) return;
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = vozEs?.lang || 'es-CL'; if (vozEs) u.voice = vozEs; u.rate = 1.05;
  speechSynthesis.speak(u);
}
export function callar() { if (puedeHablar) speechSynthesis.cancel(); }
