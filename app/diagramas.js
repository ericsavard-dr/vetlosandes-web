// Diagramas clínicos interactivos: odontograma (numeración Triadan) y mapa del cuerpo por sistemas.
// Ambos guardan su valor como JSON dentro de la consulta.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const especieDiagrama = e => /gat|felin/i.test(e || '') ? 'gato' : /perr|can/i.test(e || '') ? 'perro' : null;

// ======================= Odontograma =======================
// Triadan: cuadrante (1 sup. der., 2 sup. izq., 3 inf. izq., 4 inf. der.) + pieza (01-03 incisivos, 04 canino, 05-08 premolares, 09-11 molares).
const PIEZAS = {
  perro: { sup: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], inf: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  gato: { sup: [1, 2, 3, 4, 6, 7, 8, 9], inf: [1, 2, 3, 4, 7, 8, 9] }
};
export const ESTADOS_DIENTE = {
  'Sano': '#ffffff', 'Sarro leve': '#fde9a8', 'Sarro moderado': '#f7c948', 'Sarro severo': '#d99a06',
  'Gingivitis': '#f4a3a3', 'Fractura': '#e67e22', 'Caries / lesión': '#8e5a2b', 'Reabsorción (FORL)': '#b05cc8',
  'Movilidad': '#5dade2', 'Extracción indicada': '#e74c3c', 'Extraído': '#7f8c8d', 'Ausente': '#d5dbe1', 'Tratado': '#27ae60'
};
const tipoPieza = n => n <= 3 ? 'incisivo' : n === 4 ? 'canino' : n <= 8 ? 'premolar' : 'molar';
const NOMBRE_TIPO = { incisivo: 'Incisivo', canino: 'Canino', premolar: 'Premolar', molar: 'Molar' };
const ANCHO = { incisivo: 13, canino: 17, premolar: 21, molar: 25 };
const ALTO = { incisivo: 26, canino: 40, premolar: 30, molar: 32 };

function forma(tipo, x, y, w, h, arriba) {
  // Corona simple: canino en punta, molar con dos raíces visibles.
  const d = arriba ? 1 : -1, base = y, punta = y + d * h;
  if (tipo === 'canino') return `M${x},${base} L${x + w},${base} Q${x + w * 0.8},${punta - d * 8} ${x + w / 2},${punta} Q${x + w * 0.2},${punta - d * 8} ${x},${base}Z`;
  if (tipo === 'incisivo') return `M${x},${base} L${x + w},${base} L${x + w - 1},${punta} Q${x + w / 2},${punta + d * 3} ${x + 1},${punta}Z`;
  const r = 4;
  return `M${x},${base} L${x + w},${base} L${x + w},${punta - d * r} Q${x + w},${punta} ${x + w - r},${punta} L${x + r},${punta} Q${x},${punta} ${x},${punta - d * r}Z`;
}

export function odontogramaSVG(especie, valor = {}, { seleccion } = {}) {
  const p = PIEZAS[especie];
  const filas = [
    { arriba: true, y: 40, izq: [...p.sup].reverse().map(n => 100 + n), der: p.sup.map(n => 200 + n) },
    { arriba: false, y: 196, izq: [...p.inf].reverse().map(n => 400 + n), der: p.inf.map(n => 300 + n) }
  ];
  const sep = 3, centro = 330;
  let svg = '';
  filas.forEach(f => {
    const medir = arr => arr.reduce((s, c) => s + ANCHO[tipoPieza(c % 100)] + sep, 0);
    let x = centro - 6 - medir(f.izq);
    const dibujar = codigo => {
      const t = tipoPieza(codigo % 100), w = ANCHO[t], h = ALTO[t];
      const est = valor[codigo]?.estado || 'Sano', color = ESTADOS_DIENTE[est] || '#fff';
      const y = f.arriba ? f.y : f.y;
      const sel = seleccion === String(codigo);
      svg += `<g class="pieza" data-pieza="${codigo}" tabindex="0" role="button" aria-label="Pieza ${codigo} ${NOMBRE_TIPO[t]}: ${esc(est)}">
        <path d="${forma(t, x, f.arriba ? y : y, w, h, f.arriba)}" fill="${color}" stroke="${sel ? '#1f63a8' : '#0f2a4a'}" stroke-width="${sel ? 3 : 1.3}"/>
        ${est === 'Ausente' || est === 'Extraído' ? `<path d="M${x},${f.arriba ? y : y - h} L${x + w},${f.arriba ? y + h : y}" stroke="#c0392b" stroke-width="2"/>` : ''}
        <text x="${x + w / 2}" y="${(f.arriba ? y - 6 : y + 14) + (t === 'incisivo' ? (codigo % 2 ? 0 : (f.arriba ? -9 : 9)) : 0)}" text-anchor="middle" font-size="${t === 'incisivo' ? 8 : 9}" fill="#5e6b78">${codigo}</text>
        ${valor[codigo]?.nota ? `<circle cx="${x + w - 2}" cy="${f.arriba ? y + h + 5 : y - h - 5}" r="3" fill="#1f63a8"/>` : ''}
      </g>`;
      x += w + sep;
    };
    f.izq.forEach(dibujar); x = centro + 6; f.der.forEach(dibujar);
  });
  return `<svg viewBox="0 0 660 240" class="odontograma" style="width:100%;max-width:760px;display:block;margin:auto">
    <line x1="330" y1="10" x2="330" y2="222" stroke="#d9e0e7" stroke-dasharray="4 4"/><line x1="20" y1="115" x2="640" y2="115" stroke="#d9e0e7" stroke-dasharray="4 4"/>
    <text x="22" y="108" font-size="11" fill="#5e6b78">Derecha</text><text x="638" y="108" font-size="11" fill="#5e6b78" text-anchor="end">Izquierda</text>
    <text x="330" y="128" font-size="10" fill="#5e6b78" text-anchor="middle">Superior ↑ · Inferior ↓</text>${svg}</svg>`;
}

export function resumenOdontograma(valor = {}) {
  const cambios = Object.entries(valor).filter(([, v]) => v.estado && v.estado !== 'Sano');
  if (!cambios.length) return '';
  const grupos = {};
  cambios.forEach(([n, v]) => (grupos[v.estado] = grupos[v.estado] || []).push(n));
  return Object.entries(grupos).map(([e, ns]) => `${e}: ${ns.sort().join(', ')}`).join(' · ');
}

export function editorOdontograma(caja, especie, valorInicial = {}) {
  const valor = JSON.parse(JSON.stringify(valorInicial || {}));
  let sel = null, estadoActivo = 'Fractura';
  const pintar = () => {
    caja.innerHTML = `
      <div class="fila" style="margin-bottom:8px;gap:6px">${Object.entries(ESTADOS_DIENTE).map(([e, c]) =>
        `<button type="button" class="btn chico ${e === estadoActivo ? '' : 'sec'}" data-estado="${esc(e)}"><span style="display:inline-block;width:11px;height:11px;border-radius:3px;border:1px solid #0f2a4a;background:${c}"></span>${esc(e)}</button>`).join('')}</div>
      <p class="sutil" style="margin:0 0 6px">Elige un estado y toca las piezas para marcarlas. Toca de nuevo para volver a "Sano". La última pieza tocada se puede anotar abajo.</p>
      ${odontogramaSVG(especie, valor, { seleccion: sel })}
      <div id="det" class="fila" style="margin-top:8px"></div>
      <p class="sutil" style="margin-top:6px">${esc(resumenOdontograma(valor)) || 'Sin hallazgos dentales marcados.'}</p>`;
    caja.querySelectorAll('[data-estado]').forEach(b => b.onclick = () => { estadoActivo = b.dataset.estado; pintar(); });
    caja.querySelectorAll('.pieza').forEach(g => {
      const n = g.dataset.pieza;
      g.style.cursor = 'pointer';
      g.onclick = () => {
        sel = n;
        const actual = valor[n]?.estado || 'Sano';
        const nuevo = actual === estadoActivo ? 'Sano' : estadoActivo;
        if (nuevo === 'Sano' && !valor[n]?.nota) delete valor[n]; else valor[n] = { ...(valor[n] || {}), estado: nuevo };
        pintar();
      };
      g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); g.onclick(); } };
    });
    const det = caja.querySelector('#det');
    if (sel) {
      const t = tipoPieza(Number(sel) % 100);
      det.innerHTML = `<b>Pieza ${sel}</b><span class="sutil">${NOMBRE_TIPO[t]} · ${esc(valor[sel]?.estado || 'Sano')}</span>
        <input id="nota-pieza" placeholder="Nota de esta pieza" value="${esc(valor[sel]?.nota || '')}" style="flex:1;min-width:180px">`;
      det.querySelector('#nota-pieza').oninput = e => {
        const v = e.target.value.trim();
        if (v) valor[sel] = { estado: valor[sel]?.estado || 'Sano', nota: v };
        else if (valor[sel]) { delete valor[sel].nota; if (valor[sel].estado === 'Sano') delete valor[sel]; }
      };
    }
  };
  pintar();
  return { valor: () => valor };
}

// ======================= Mapa del cuerpo =======================
export const SISTEMAS = {
  'Piel y pelaje': { color: '#d35400', zonas: ['piel'] },
  'Músculo-esquelético': { color: '#8e44ad', zonas: ['columna', 'pata-ant-izq', 'pata-ant-der', 'pata-post-izq', 'pata-post-der', 'cadera', 'cola'] },
  'Nervioso': { color: '#2c3e50', zonas: ['cerebro', 'columna'] },
  'Ojos': { color: '#16a085', zonas: ['ojo'] },
  'Oídos': { color: '#c0392b', zonas: ['oreja'] },
  'Boca y dientes': { color: '#e67e22', zonas: ['boca'] },
  'Respiratorio': { color: '#2980b9', zonas: ['nariz', 'pulmones', 'cuello'] },
  'Cardiovascular': { color: '#e74c3c', zonas: ['corazon'] },
  'Digestivo': { color: '#b7950b', zonas: ['boca', 'estomago', 'higado', 'intestinos'] },
  'Urinario': { color: '#1abc9c', zonas: ['rinones', 'vejiga'] },
  'Reproductor': { color: '#d63384', zonas: ['reproductor', 'mamas'] }
};
export const NOMBRE_ZONA = {
  cabeza: 'Cabeza', cerebro: 'Cerebro', ojo: 'Ojos', oreja: 'Oídos / orejas', nariz: 'Nariz', boca: 'Boca', cuello: 'Cuello / garganta',
  torax: 'Tórax', pulmones: 'Pulmones', corazon: 'Corazón', abdomen: 'Abdomen', estomago: 'Estómago', higado: 'Hígado',
  intestinos: 'Intestinos', rinones: 'Riñones', vejiga: 'Vejiga', reproductor: 'Aparato reproductor', mamas: 'Glándulas mamarias',
  columna: 'Columna', cadera: 'Cadera', cola: 'Cola', 'pata-ant-izq': 'Pata delantera izquierda', 'pata-ant-der': 'Pata delantera derecha',
  'pata-post-izq': 'Pata trasera izquierda', 'pata-post-der': 'Pata trasera derecha', piel: 'Piel / pelaje'
};
export const TIPOS_HALLAZGO = ['Dolor', 'Inflamación', 'Herida', 'Masa / bulto', 'Picazón', 'Pérdida de pelo', 'Cojera', 'Secreción', 'Sangrado', 'Ruido anormal', 'Otro'];

function cuerpoSVG(especie) {
  const gato = especie === 'gato';
  // Silueta lateral (mirando a la izquierda). Las patas del lado izquierdo del animal se dibujan más oscuras (lado visible).
  const cabeza = gato ? '<ellipse data-z="cabeza" cx="92" cy="92" rx="34" ry="30"/>' : '<ellipse data-z="cabeza" cx="92" cy="88" rx="38" ry="32"/>';
  const hocico = gato ? '<ellipse data-z="boca" cx="62" cy="106" rx="14" ry="10"/>' : '<ellipse data-z="boca" cx="50" cy="104" rx="26" ry="15"/>';
  const nariz = gato ? '<circle data-z="nariz" cx="50" cy="100" r="5"/>' : '<circle data-z="nariz" cx="26" cy="98" r="7"/>';
  const oreja = gato ? '<path data-z="oreja" d="M92,64 L104,30 L120,70Z"/>' : '<path data-z="oreja" d="M104,62 Q132,60 128,112 Q112,110 102,84Z"/>';
  const cola = gato ? '<path data-z="cola" d="M352,128 Q400,120 392,60 Q388,40 378,46 Q384,96 346,112Z"/>' : '<path data-z="cola" d="M350,118 Q392,96 388,60 L378,58 Q378,92 344,104Z"/>';
  return `
    <g class="zonas">
      <path data-z="cuello" d="M108,70 L160,92 L160,150 L112,118Z"/>
      <path data-z="torax" d="M150,92 Q200,78 240,84 L240,176 Q196,186 158,168 Q140,132 150,92Z"/>
      <path data-z="abdomen" d="M240,84 Q300,82 340,100 Q360,130 336,168 Q290,184 240,176Z"/>
      <rect data-z="pata-ant-der" x="176" y="160" width="20" height="80" rx="9"/>
      <rect data-z="pata-post-der" x="306" y="156" width="22" height="84" rx="9"/>
      <rect data-z="pata-ant-izq" x="160" y="164" width="22" height="84" rx="9" class="visible"/>
      <rect data-z="pata-post-izq" x="290" y="160" width="24" height="88" rx="10" class="visible"/>
      <path data-z="cadera" d="M300,96 Q340,96 348,120 Q340,150 306,156 Q292,128 300,96Z" class="sutil-zona"/>
      ${cola}${cabeza}${hocico}${nariz}${oreja}
      <circle data-z="ojo" cx="76" cy="80" r="6"/>
    </g>
    <g class="organos">
      <ellipse data-z="cerebro" cx="98" cy="80" rx="16" ry="11"/>
      <path data-z="columna" d="M112,74 Q230,70 344,98" fill="none" stroke-width="7" stroke-linecap="round"/>
      <ellipse data-z="pulmones" cx="198" cy="118" rx="34" ry="22"/>
      <path data-z="corazon" d="M204,146 C190,132 184,150 198,160 L206,166 L214,160 C228,150 220,132 206,146Z"/>
      <ellipse data-z="higado" cx="252" cy="128" rx="16" ry="22"/>
      <ellipse data-z="estomago" cx="272" cy="118" rx="16" ry="12"/>
      <path data-z="intestinos" d="M262,150 q10,-10 20,0 t20,0 t20,0 M264,160 q10,-8 20,0 t20,0" fill="none" stroke-width="6" stroke-linecap="round"/>
      <ellipse data-z="rinones" cx="300" cy="104" rx="12" ry="8"/>
      <ellipse data-z="vejiga" cx="332" cy="146" rx="11" ry="10"/>
      <ellipse data-z="reproductor" cx="336" cy="164" rx="9" ry="6"/>
      <path data-z="mamas" d="M196,180 h120" fill="none" stroke-width="5" stroke-dasharray="2 14" stroke-linecap="round"/>
    </g>`;
}

export function mapaSVG(especie, hallazgos = [], { sistema = null, interactivo = false } = {}) {
  const zonasSistema = sistema ? new Set(SISTEMAS[sistema].zonas) : null;
  const color = sistema ? SISTEMAS[sistema].color : '#1f63a8';
  const marcas = hallazgos.map((h, i) => {
    const c = h.intensidad >= 7 ? '#c0392b' : h.intensidad >= 4 ? '#e67e22' : '#f1c40f';
    return `<g class="marca" data-i="${i}"><circle cx="${h.x}" cy="${h.y}" r="10" fill="${c}" stroke="#fff" stroke-width="2"/>
      <text x="${h.x}" y="${h.y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${i + 1}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 410 260" class="mapa-cuerpo ${interactivo ? 'interactivo' : ''}" style="width:100%;max-width:560px;display:block;margin:auto;touch-action:manipulation">
    <style>
      .mapa-cuerpo .zonas>*{fill:#e3f1fb;stroke:#0f2a4a;stroke-width:1.4}
      .mapa-cuerpo .zonas .visible{fill:#d2e7f7}
      .mapa-cuerpo .organos>*{fill:${sistema ? '#ffffff00' : '#ffffff00'};stroke:#9fb3c8;stroke-width:1;opacity:.55}
      .mapa-cuerpo .organos path[fill=none]{stroke:#9fb3c8}
      ${zonasSistema ? [...zonasSistema].map(z => `.mapa-cuerpo [data-z="${z}"]{fill:${color}55!important;stroke:${color}!important;stroke-width:2.4!important;opacity:1!important}
        .mapa-cuerpo path[data-z="${z}"][fill=none]{fill:none!important}`).join('') : ''}
      ${zonasSistema?.has('piel') ? `.mapa-cuerpo .zonas>*{stroke:${color};stroke-width:3}` : ''}
      .mapa-cuerpo.interactivo [data-z]{cursor:crosshair}
      .mapa-cuerpo.interactivo [data-z]:hover{filter:brightness(.93)}
    </style>
    ${cuerpoSVG(especie)}${marcas}
    <text x="12" y="252" font-size="10" fill="#5e6b78">Vista lateral izquierda · cabeza a la izquierda</text>
  </svg>`;
}

export const textoHallazgo = h => `${h.tipo} en ${NOMBRE_ZONA[h.zona] || h.zona}${h.intensidad != null && h.intensidad !== '' ? ` (${h.intensidad}/10)` : ''}${h.lado ? ', ' + h.lado.toLowerCase() : ''}${h.desde ? ', desde hace ' + h.desde : ''}${h.efecto ? '. ' + h.efecto : ''}${h.nota ? '. ' + h.nota : ''}`;

export function editorMapa(caja, especie, inicial = [], { abrirDialogo }) {
  const hallazgos = JSON.parse(JSON.stringify(inicial || []));
  let sistema = null;
  const pintar = () => {
    caja.innerHTML = `
      <div class="fila" style="gap:6px;margin-bottom:8px"><button type="button" class="btn chico ${!sistema ? '' : 'sec'}" data-s="">Todo</button>
        ${Object.entries(SISTEMAS).map(([s, v]) => `<button type="button" class="btn chico ${s === sistema ? '' : 'sec'}" data-s="${esc(s)}"><span style="width:9px;height:9px;border-radius:50%;background:${v.color};display:inline-block"></span>${esc(s)}</button>`).join('')}</div>
      <p class="sutil" style="margin:0 0 6px">Elige un sistema para resaltar sus órganos y toca el lugar afectado para registrar qué tiene y cuánto le duele.</p>
      ${mapaSVG(especie, hallazgos, { sistema, interactivo: true })}
      <ol class="hallazgos">${hallazgos.map((h, i) => `<li><span class="crece">${esc(textoHallazgo(h))}</span>
        <button type="button" class="btn chico sec" data-ed="${i}">Editar</button><button type="button" class="btn chico peligro" data-del="${i}">Quitar</button></li>`).join('')}</ol>
      ${hallazgos.length ? '' : '<p class="sutil">Sin hallazgos marcados.</p>'}`;
    caja.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sistema = b.dataset.s || null; pintar(); });
    const svg = caja.querySelector('svg');
    svg.addEventListener('click', e => {
      const marca = e.target.closest('.marca'); if (marca) return editar(Number(marca.dataset.i));
      const z = e.target.closest('[data-z]'); if (!z) return;
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const zona = z.dataset.z;
      const sis = sistema || Object.entries(SISTEMAS).find(([, v]) => v.zonas.includes(zona))?.[0] || '';
      editar(null, { x: Math.round(p.x), y: Math.round(p.y), zona, sistema: sis, tipo: 'Dolor', intensidad: 5 });
    });
    caja.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => editar(Number(b.dataset.ed)));
    caja.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { hallazgos.splice(Number(b.dataset.del), 1); pintar(); });
  };
  const editar = (i, nuevo) => {
    const h = i != null ? hallazgos[i] : nuevo;
    abrirDialogo(`<h2>${esc(NOMBRE_ZONA[h.zona] || h.zona)}</h2><form class="grid" id="f-hall">
      <label>Qué tiene<select name="tipo">${TIPOS_HALLAZGO.map(t => `<option${t === h.tipo ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Zona<select name="zona">${Object.entries(NOMBRE_ZONA).map(([k, t]) => `<option value="${k}"${k === h.zona ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Sistema<select name="sistema"><option></option>${Object.keys(SISTEMAS).map(s => `<option${s === h.sistema ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
      <label>Lado<select name="lado"><option></option>${['Izquierdo', 'Derecho', 'Ambos'].map(s => `<option${s === h.lado ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="ancho">Intensidad (0 = nada, 10 = máxima): <b id="iv">${h.intensidad ?? 5}</b><input type="range" name="intensidad" min="0" max="10" value="${h.intensidad ?? 5}"></label>
      <label>Desde cuándo<input name="desde" value="${esc(h.desde || '')}" placeholder="3 días"></label>
      <label>Cómo afecta<input name="efecto" value="${esc(h.efecto || '')}" placeholder="No apoya la pata, no come…"></label>
      <label class="ancho">Nota<textarea name="nota">${esc(h.nota || '')}</textarea></label>
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
      const f = d.querySelector('#f-hall');
      f.intensidad.oninput = () => d.querySelector('#iv').textContent = f.intensidad.value;
      f.onsubmit = e => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(f));
        const fila = { ...h, ...v, intensidad: Number(v.intensidad) };
        if (i != null) hallazgos[i] = fila; else hallazgos.push(fila);
        d.close(); pintar();
      };
    });
  };
  pintar();
  return { valor: () => hallazgos };
}
