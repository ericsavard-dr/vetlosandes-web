// Página pública: confirma que una receta u orden existe, quién la firmó y que su contenido no fue alterado.
import { createClient } from './vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { huella } from './documentos.js';
import { demo } from './datos.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r = document.getElementById('r'), input = document.getElementById('c');

async function buscar(codigo) {
  if (SUPABASE_URL && SUPABASE_ANON_KEY && localStorage.getItem('vetlosandes-modo') !== 'demo') {
    const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { data, error } = await sb.rpc('verificar_documento', { p_codigo: codigo });
    if (error) throw new Error(error.message);
    return data;
  }
  return demo().verificar(codigo);
}

async function verificar(codigo) {
  codigo = String(codigo || '').trim().toUpperCase();
  if (!codigo) return;
  r.innerHTML = '<p class="cargando">Verificando…</p>';
  try {
    const d = await buscar(codigo);
    if (!d) { r.innerHTML = '<div class="tarjeta"><h2 style="color:var(--mal)">No encontrado</h2><p>No existe ningún documento con ese código. Revisa que esté bien escrito.</p></div>'; return; }
    const intacto = (await huella(d)) === d.hash;
    const k = d.contenido;
    const estado = d.anulado ? ['var(--mal)', `Documento ANULADO${d.anulado_motivo ? ': ' + esc(d.anulado_motivo) : ''}`]
      : intacto ? ['var(--ok)', 'Documento auténtico y vigente'] : ['var(--mal)', 'El contenido no coincide con la firma'];
    const cuerpo = d.tipo === 'receta'
      ? (k.items || []).map((i, n) => `<li><b>${esc(i.medicamento)}</b>${i.presentacion ? ' (' + esc(i.presentacion) + ')' : ''}<br><span class="sutil">${esc([i.dosis, i.via, i.frecuencia && 'cada ' + i.frecuencia, i.duracion && 'durante ' + i.duracion, i.cantidad && 'cantidad: ' + i.cantidad].filter(Boolean).join(' · '))}</span></li>`).join('')
      : (k.examenes || []).map(e => `<li>${esc(e)}</li>`).join('');
    r.innerHTML = `<div class="tarjeta"><h2 style="color:${estado[0]};margin-top:0">${estado[1]}</h2>
      <div class="ficha-datos">
        <div><span>Documento</span>${d.tipo === 'receta' ? 'Receta' : 'Orden de exámenes'} N° ${esc(d.folio)}</div>
        <div><span>Emitido</span>${esc(new Date(k.emitido || d.fecha).toLocaleString('es-CL'))}</div>
        <div><span>Clínica</span>${esc(k.clinica?.nombre)}</div>
        <div><span>Firmado por</span>${esc(k.firmante?.nombre)}${k.firmante?.rut ? ' · RUT ' + esc(k.firmante.rut) : ''}</div>
        <div><span>Paciente</span>${esc(k.paciente?.nombre)} (${esc(k.paciente?.especie)})</div>
        <div><span>Tutor</span>${esc(k.tutor?.nombre)}</div>
      </div>
      <h2>${d.tipo === 'receta' ? 'Medicamentos' : 'Exámenes'}</h2><ol>${cuerpo}</ol>
      <p class="sutil" style="word-break:break-all">Código ${esc(d.codigo)} · SHA-256 ${esc(d.hash)}</p></div>`;
  } catch (e) { r.innerHTML = `<p class="vacio">No se pudo verificar: ${esc(e.message)}</p>`; }
}

document.getElementById('f').onsubmit = e => { e.preventDefault(); history.replaceState(null, '', '?c=' + input.value.trim().toUpperCase()); verificar(input.value); };
const inicial = new URLSearchParams(location.search).get('c');
if (inicial) { input.value = inicial; verificar(inicial); }
