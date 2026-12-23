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
        <path d="${forma(t, x, f.arriba ? y : y, w, h, f.arriba)}" fill="${color}" stroke="${sel ? '#7457c8' : '#3d3650'}" stroke-width="${sel ? 3 : 1.3}"/>
        ${est === 'Ausente' || est === 'Extraído' ? `<path d="M${x},${f.arriba ? y : y - h} L${x + w},${f.arriba ? y + h : y}" stroke="#c0392b" stroke-width="2"/>` : ''}
        <text x="${x + w / 2}" y="${(f.arriba ? y - 6 : y + 14) + (t === 'incisivo' ? (codigo % 2 ? 0 : (f.arriba ? -9 : 9)) : 0)}" text-anchor="middle" font-size="${t === 'incisivo' ? 8 : 9}" fill="#6b6777">${codigo}</text>
        ${valor[codigo]?.nota ? `<circle cx="${x + w - 2}" cy="${f.arriba ? y + h + 5 : y - h - 5}" r="3" fill="#7457c8"/>` : ''}
      </g>`;
      x += w + sep;
    };
    f.izq.forEach(dibujar); x = centro + 6; f.der.forEach(dibujar);
  });
  return `<svg viewBox="0 0 660 240" class="odontograma" style="width:100%;max-width:760px;display:block;margin:auto">
    <line x1="330" y1="10" x2="330" y2="222" stroke="#ebe4da" stroke-dasharray="4 4"/><line x1="20" y1="115" x2="640" y2="115" stroke="#ebe4da" stroke-dasharray="4 4"/>
    <text x="22" y="108" font-size="11" fill="#6b6777">Derecha</text><text x="638" y="108" font-size="11" fill="#6b6777" text-anchor="end">Izquierda</text>
    <text x="330" y="128" font-size="10" fill="#6b6777" text-anchor="middle">Superior ↑ · Inferior ↓</text>${svg}</svg>`;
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
        `<button type="button" class="btn chico ${e === estadoActivo ? '' : 'sec'}" data-estado="${esc(e)}"><span style="display:inline-block;width:11px;height:11px;border-radius:3px;border:1px solid #3d3650;background:${c}"></span>${esc(e)}</button>`).join('')}</div>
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

// Siluetas vistas desde arriba (dorsal) y desde abajo (ventral), cabeza hacia arriba.
// Se define la mitad derecha del contorno y se refleja; luego se suaviza con curvas.
const MITAD = {
  perro: [[100,14],[108,16],[113,30],[116,46],[121,57],[132,60],[146,66],[154,80],[152,98],[142,104],[131,96],[124,92],[121,106],
    [126,122],[140,132],[156,146],[168,164],[174,180],[176,191],[168,197],[158,192],[152,178],[142,164],[133,158],[134,180],
    [138,206],[136,232],[130,252],[134,270],[146,282],[160,296],[168,316],[171,332],[172,344],[163,349],[155,342],[151,326],
    [142,312],[132,304],[124,314],[112,322],[100,324]],
  gato: [[100,30],[108,31],[116,36],[121,42],[129,26],[136,18],[138,36],[135,54],[128,68],[118,80],[116,94],
    [122,108],[134,118],[146,132],[154,150],[158,164],[159,174],[151,179],[144,173],[140,158],[132,146],[127,142],[128,168],
    [131,196],[128,224],[124,240],[128,256],[140,266],[150,282],[156,300],[158,312],[150,318],[142,311],[139,298],
    [130,286],[122,282],[116,292],[108,298],[100,300]]
};
const COLA = {
  perro: 'M95,322 Q92,350 98,372 Q101,382 104,372 Q109,350 105,322Z',
  gato: 'M96,298 Q90,330 98,356 Q108,382 122,388 Q128,388 124,382 Q110,370 106,346 Q102,322 104,298Z'
};
function suave(puntos) {
  const n = puntos.length, P = i => puntos[(i + n) % n];
  let d = `M${P(0)[0]},${P(0)[1]}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d + 'Z';
}
const contorno = especie => { const m = MITAD[especie]; return suave([...m, ...m.slice(1, -1).reverse().map(([x, y]) => [200 - x, y])]); };

// Medidas de referencia de cada especie (en coordenadas del panel de 200 x 400).
const GEO = {
  perro: { cabeza: 104, cuello: 126, torax: 214, abdomen: 300, cadera: 324, ancho: 36, ojo: 50, oreja: [146, 82] },
  gato: { cabeza: 92, cuello: 112, torax: 200, abdomen: 278, cadera: 300, ancho: 32, ojo: 52, oreja: [132, 36] }
};

// Órganos: [zona, forma SVG] por vista. En la vista ventral el lado izquierdo del animal queda a la derecha de la imagen.
function organos(especie, vista) {
  const g = GEO[especie], v = vista === 'ventral', L = x => v ? 200 - x : x;  // L: posición para el lado izquierdo del animal
  const ty = g.cuello, ay = g.torax, gato = especie === 'gato';
  return [
    ['cerebro', `<ellipse cx="100" cy="${g.ojo + 10}" rx="${gato ? 11 : 13}" ry="${gato ? 9 : 11}"/>`],
    ['ojo', `<circle cx="${100 - (gato ? 11 : 12)}" cy="${g.ojo}" r="4.5"/><circle cx="${100 + (gato ? 11 : 12)}" cy="${g.ojo}" r="4.5"/>`],
    ['oreja', `<ellipse cx="${g.oreja[0]}" cy="${g.oreja[1]}" rx="9" ry="13"/><ellipse cx="${200 - g.oreja[0]}" cy="${g.oreja[1]}" rx="9" ry="13"/>`],
    ['nariz', `<ellipse cx="100" cy="${gato ? 34 : 20}" rx="7" ry="5"/>`],
    ...(v ? [['boca', `<path d="M${gato ? 90 : 88},${gato ? 46 : 38} Q100,${gato ? 56 : 50} ${gato ? 110 : 112},${gato ? 46 : 38}" fill="none" stroke-width="5" stroke-linecap="round"/>`]] : []),
    ['pulmones', `<ellipse cx="86" cy="${ty + 38}" rx="14" ry="${gato ? 24 : 28}"/><ellipse cx="114" cy="${ty + 38}" rx="14" ry="${gato ? 24 : 28}"/>`],
    ['corazon', `<path d="M${L(96)},${ty + 66} c-9,-9 -17,1 -9,10 l9,9 l9,-9 c8,-9 0,-19 -9,-10z"/>`],
    ['higado', `<ellipse cx="100" cy="${ay + 8}" rx="${gato ? 22 : 26}" ry="9"/>`],
    ['estomago', `<ellipse cx="${L(88)}" cy="${ay + 24}" rx="11" ry="8"/>`],
    ...(v ? [] : [['rinones', `<ellipse cx="${L(88)}" cy="${ay + 42}" rx="6" ry="9"/><ellipse cx="${200 - L(88)}" cy="${ay + 48}" rx="6" ry="9"/>`]]),
    ...(v ? [['intestinos', `<path d="M86,${ay + 40} q7,-7 14,0 t14,0 M86,${ay + 52} q7,-7 14,0 t14,0 M90,${ay + 64} q5,-5 10,0 t10,0" fill="none" stroke-width="4.5" stroke-linecap="round"/>`]] : []),
    ...(v ? [['vejiga', `<ellipse cx="100" cy="${g.abdomen - 8}" rx="8" ry="7"/>`], ['reproductor', `<ellipse cx="100" cy="${g.abdomen + 6}" rx="5" ry="6"/>`],
      ['mamas', [0, 1, 2, 3, 4].map(k => `<circle cx="88" cy="${ty + 44 + k * (g.abdomen - ty - 60) / 4}" r="2.6"/><circle cx="112" cy="${ty + 44 + k * (g.abdomen - ty - 60) / 4}" r="2.6"/>`).join('')]] : []),
    ...(v ? [] : [['columna', `<path d="M100,${g.cabeza} L100,${g.cadera - 4}" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 7"/>`]])
  ];
}

// Zona del cuerpo y lado según el punto tocado (si no se tocó un órgano).
function zonaPorPunto(especie, vista, x, y) {
  const g = GEO[especie], dx = x - 100;
  const derecha = vista === 'ventral' ? dx < 0 : dx > 0;
  const lado = Math.abs(dx) < 6 ? '' : derecha ? 'Derecho' : 'Izquierdo';
  const sufijo = derecha ? 'der' : 'izq';
  if (y > g.cadera) return { zona: 'cola', lado: '' };
  if (y < g.cabeza) return { zona: Math.abs(dx) > (especie === 'gato' ? 22 : 30) ? 'oreja' : 'cabeza', lado };
  if (y < g.cuello) return { zona: 'cuello', lado };
  if (Math.abs(dx) > g.ancho) return { zona: y < (g.torax + g.cuello) / 2 + 10 ? `pata-ant-${sufijo}` : y > g.torax + 20 ? `pata-post-${sufijo}` : 'torax', lado };
  if (y < g.torax) return { zona: 'torax', lado };
  if (y < g.abdomen) return { zona: 'abdomen', lado };
  return { zona: 'cadera', lado };
}

function panel(especie, vista, dx) {
  return `<g transform="translate(${dx},14)" data-vista="${vista}">
    <path class="silueta" d="${contorno(especie)}"/>
    <path class="silueta" d="${COLA[especie]}"/>
    ${vista === 'dorsal' ? `<path class="pliegue" d="M${100 - GEO[especie].ancho + 6},${GEO[especie].cuello + 6} Q100,${GEO[especie].cuello + 20} ${100 + GEO[especie].ancho - 6},${GEO[especie].cuello + 6}"/>`
      : `<path class="pliegue" d="M100,${GEO[especie].cuello + 8} L100,${GEO[especie].torax - 10}"/>`}
    <g class="organos">${organos(especie, vista).map(([z, f]) => `<g data-z="${z}">${f}</g>`).join('')}</g>
    <text x="100" y="${especie === 'gato' ? 404 : 396}" text-anchor="middle" font-size="12" font-weight="700" fill="#6b6777">${vista === 'dorsal' ? 'Dorsal (lomo)' : 'Ventral (vientre)'}</text>
    <text x="8" y="200" font-size="10" fill="#b8acd8" transform="rotate(-90 8 200)" text-anchor="middle">${vista === 'dorsal' ? 'Izquierdo' : 'Derecho'}</text>
    <text x="192" y="200" font-size="10" fill="#b8acd8" transform="rotate(90 192 200)" text-anchor="middle">${vista === 'dorsal' ? 'Derecho' : 'Izquierdo'}</text>
  </g>`;
}

export function mapaSVG(especie, hallazgos = [], { sistema = null, interactivo = false } = {}) {
  const uid = 'mc' + Math.random().toString(36).slice(2, 8);
  const zonasSistema = sistema ? new Set(SISTEMAS[sistema].zonas) : null;
  const color = sistema ? SISTEMAS[sistema].color : '#1f63a8';
  const marcas = hallazgos.filter(h => h.vista).map((h, i) => {
    const c = h.intensidad >= 7 ? '#c0392b' : h.intensidad >= 4 ? '#e67e22' : '#f1c40f';
    return `<g class="marca" data-i="${hallazgos.indexOf(h)}"><circle cx="${h.x}" cy="${h.y}" r="9" fill="${c}" stroke="#fff" stroke-width="2"/>
      <text x="${h.x}" y="${h.y + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">${hallazgos.indexOf(h) + 1}</text></g>`;
  }).join('');
  return `<svg id="${uid}" viewBox="0 0 420 430" class="mapa-cuerpo ${interactivo ? 'interactivo' : ''}" data-especie="${especie}" style="width:100%;max-width:520px;display:block;margin:auto;touch-action:manipulation">
    <style>
      #${uid} .silueta{fill:#f7f5fc;stroke:#3d3650;stroke-width:1.6;stroke-linejoin:round}
      #${uid} .pliegue{fill:none;stroke:#cfc6e6;stroke-width:1.2;stroke-dasharray:3 4}
      #${uid} .organos [data-z] *{fill:#ece7f7;stroke:#b8acd8;stroke-width:1}
      #${uid} .organos [data-z] [fill=none]{fill:none}
      ${sistema ? '#${uid} .organos [data-z] *{opacity:.35}' : ''}
      ${zonasSistema ? [...zonasSistema].map(z => `#${uid} .organos [data-z="${z}"] *{fill:${color}77;stroke:${color};stroke-width:2;opacity:1}
        #${uid} .organos [data-z="${z}"] [fill=none]{fill:none;stroke-width:4.5}`).join('') : ''}
      ${zonasSistema?.has('piel') ? `#${uid} .silueta{stroke:${color};stroke-width:3;fill:${color}14}` : ''}
      ${zonasSistema && ['pata-ant-izq', 'cola', 'columna', 'cuello'].some(z => zonasSistema.has(z)) ? `#${uid} .silueta{stroke:${color};stroke-width:2.2}` : ''}
      #${uid}.interactivo .silueta,#${uid}.interactivo [data-z]{cursor:crosshair}
      #${uid}.interactivo [data-z]:hover *{stroke:#7457c8}
    </style>
    ${panel(especie, 'dorsal', 0)}${panel(especie, 'ventral', 210)}${marcas}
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
      const g = e.target.closest('[data-vista]'); if (!g) return;
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const vista = g.dataset.vista, ox = vista === 'ventral' ? 210 : 0, lx = p.x - ox, ly = p.y - 14;
      const organo = e.target.closest('[data-z]')?.dataset.z;
      const porPunto = zonaPorPunto(especie, vista, lx, ly);
      const zona = organo || porPunto.zona;
      const sis = sistema && SISTEMAS[sistema].zonas.includes(zona) ? sistema : Object.entries(SISTEMAS).find(([, v]) => v.zonas.includes(zona))?.[0] || '';
      editar(null, { x: Math.round(p.x), y: Math.round(p.y), vista, zona, lado: porPunto.lado, sistema: sis, tipo: 'Dolor', intensidad: 5 });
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
