// Recetas y órdenes: firma (código + SHA-256) y PDF.
// Firma electrónica simple (Ley 19.799): imagen de la firma del profesional + registro inalterable en la base
// + código de verificación público y huella SHA-256 del contenido.

// JSON con llaves ordenadas: el mismo contenido siempre produce la misma huella, aunque la base reordene las llaves.
export function canonico(v) {
  if (Array.isArray(v)) return '[' + v.map(canonico).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canonico(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
export async function sha256(texto) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export const huella = d => sha256(canonico({ tipo: d.tipo, codigo: d.codigo, contenido: d.contenido }));
export function nuevoCodigo() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(10));
  return [...r].map(x => abc[x % abc.length]).join('');
}
export const urlVerificar = codigo => new URL('verificar.html?c=' + codigo, location.href.split('#')[0]).href;

export const EXAMENES = ['Hemograma', 'Perfil bioquímico', 'Perfil renal', 'Perfil hepático', 'Urianálisis', 'Coproparasitario',
  'Radiografía', 'Ecografía abdominal', 'Electrocardiograma', 'Test Distemper', 'Test Parvovirus', 'Test VIF / ViLeF',
  'Citología', 'Cultivo y antibiograma', 'Raspado de piel', 'T4 total'];

const edadTexto = nac => {
  if (!nac) return '';
  const [y, m, d] = nac.split('-').map(Number); const n = new Date(y, m - 1, d), h = new Date();
  let meses = (h.getFullYear() - n.getFullYear()) * 12 + h.getMonth() - n.getMonth(); if (h.getDate() < n.getDate()) meses--;
  return meses < 12 ? `${Math.max(meses, 0)} meses` : `${Math.floor(meses / 12)} año${meses >= 24 ? 's' : ''}`;
};

// Deja todo lo necesario para imprimir el documento dentro del contenido firmado.
export function armarContenido({ tipo, clinica, paciente, tutor, firmante, peso, items, examenes, notas, destino }) {
  return {
    emitido: new Date().toISOString(),
    clinica: { nombre: clinica.nombre, rut: clinica.rut || '', direccion: [clinica.direccion, clinica.ciudad].filter(Boolean).join(', '),
      telefono: clinica.telefono || '', correo: clinica.correo || '' },
    paciente: { nombre: paciente.nombre, especie: paciente.especie || '', raza: paciente.raza || '', sexo: paciente.sexo || '',
      edad: edadTexto(paciente.nacimiento), peso: peso ? `${peso} kg` : '', chip: paciente.chip || '' },
    tutor: { nombre: tutor?.nombre || '', rut: tutor?.rut || '', telefono: tutor?.telefono || '', correo: tutor?.correo || '', direccion: tutor?.direccion || '' },
    firmante: { nombre: firmante.nombre, rut: firmante.rut || '', titulo: firmante.titulo || '' },
    ...(tipo === 'receta' ? { items } : { examenes, destino: destino || '' }),
    notas: notas || ''
  };
}

const cargar = async () => (await import('./vendor/pdf.js'));
const fechaLarga = iso => new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });

// doc: fila de la tabla documentos. logo: data URL de la clínica (opcional).
export async function generarPDF(doc, logo) {
  const { jsPDF, qrDataURL } = await cargar();
  const k = doc.contenido;
  const pdf = new jsPDF({ unit: 'mm', format: 'letter' });
  const W = 215.9, H = 279.4, M = 18;
  const azul = [74, 58, 150], gris = [107, 103, 119]; // violeta de la paleta
  let y = M;

  // Encabezado
  let x0 = M;
  if (logo) {
    try {
      const p = pdf.getImageProperties(logo);
      const esc = Math.min(40 / p.width, 24 / p.height), w = p.width * esc, h = p.height * esc;
      pdf.addImage(logo, p.fileType || 'PNG', M, y, w, h); x0 = M + w + 6;
    } catch (e) { /* logo inválido: se omite */ }
  }
  pdf.setTextColor(...azul).setFont('helvetica', 'bold').setFontSize(15).text(k.clinica.nombre || '', x0, y + 6);
  pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris);
  [k.clinica.direccion, [k.clinica.telefono, k.clinica.correo].filter(Boolean).join(' · '), k.clinica.rut ? 'RUT ' + k.clinica.rut : '']
    .filter(Boolean).forEach((l, i) => pdf.text(l, x0, y + 12 + i * 4.5));
  pdf.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...azul).text(doc.folio != null ? `Folio N° ${String(doc.folio).padStart(6, '0')}` : 'Folio por asignar', W - M, y + 6, { align: 'right' });
  pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris).text(fechaLarga(k.emitido || doc.fecha), W - M, y + 12, { align: 'right' });
  y += 30;
  pdf.setDrawColor(31, 99, 168).setLineWidth(0.6).line(M, y, W - M, y); y += 9;
  pdf.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...azul)
    .text(doc.tipo === 'receta' ? 'RECETA MÉDICO VETERINARIA' : 'ORDEN DE EXÁMENES', W / 2, y, { align: 'center' });
  y += 7;

  // Paciente y tutor
  const caja = (titulo, filas, x, w) => {
    pdf.setFillColor(244, 246, 249).roundedRect(x, y, w, 30, 2, 2, 'F');
    pdf.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...gris).text(titulo, x + 4, y + 5.5);
    filas.filter(([, v]) => v).slice(0, 5).forEach(([e, v], i) => {
      pdf.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...azul).text(e, x + 4, y + 11 + i * 4.5);
      pdf.setFont('helvetica', 'normal').setTextColor(22, 32, 43).text(pdf.splitTextToSize(String(v), w - 30)[0], x + 24, y + 11 + i * 4.5);
    });
  };
  const mitad = (W - 2 * M - 6) / 2;
  caja('PACIENTE', [['Nombre', k.paciente.nombre], ['Especie', [k.paciente.especie, k.paciente.raza].filter(Boolean).join(' · ')],
    ['Sexo', k.paciente.sexo], ['Edad', k.paciente.edad], ['Peso', k.paciente.peso || (k.paciente.chip ? '' : '')]], M, mitad);
  caja('TUTOR', [['Nombre', k.tutor.nombre], ['RUT', k.tutor.rut], ['Teléfono', k.tutor.telefono], ['Correo', k.tutor.correo], ['Dirección', k.tutor.direccion]], M + mitad + 6, mitad);
  y += 38;

  const limite = H - 78;
  const salto = alto => { if (y + alto > limite) { pdf.addPage(); y = M; } };
  const parrafo = (texto, tam = 10, estilo = 'normal', color = [22, 32, 43], sangria = 0) => {
    pdf.setFont('helvetica', estilo).setFontSize(tam).setTextColor(...color);
    pdf.splitTextToSize(String(texto), W - 2 * M - sangria).forEach(l => { salto(5); pdf.text(l, M + sangria, y); y += tam * 0.45; });
  };

  if (doc.tipo === 'receta') {
    pdf.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...azul).text('Rp.', M, y); y += 8;
    (k.items || []).forEach((it, i) => {
      salto(16);
      parrafo(`${i + 1}. ${it.medicamento}${it.presentacion ? ' (' + it.presentacion + ')' : ''}`, 11, 'bold', azul);
      const pauta = [it.dosis && 'Dosis: ' + it.dosis, it.via && 'Vía: ' + it.via, it.frecuencia && 'Cada ' + it.frecuencia, it.duracion && 'Durante ' + it.duracion].filter(Boolean).join('  ·  ');
      if (pauta) parrafo(pauta, 10, 'normal', [22, 32, 43], 5);
      if (it.cantidad) parrafo('Cantidad a dispensar: ' + it.cantidad, 10, 'normal', [22, 32, 43], 5);
      if (it.indicaciones) parrafo(it.indicaciones, 10, 'italic', gris, 5);
      y += 3;
    });
  } else {
    pdf.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...azul).text('Se solicita:', M, y); y += 7;
    (k.examenes || []).forEach(e => { salto(6); pdf.setDrawColor(...azul).setLineWidth(0.3).rect(M + 1, y - 3.2, 3.5, 3.5); pdf.setFont('helvetica', 'normal').setFontSize(10.5).setTextColor(22, 32, 43).text(e, M + 8, y); y += 6.5; });
    if (k.destino) { y += 2; parrafo('Destino: ' + k.destino, 10, 'normal'); }
  }
  if (k.notas) { y += 3; parrafo(doc.tipo === 'receta' ? 'Indicaciones generales' : 'Antecedentes / sospecha diagnóstica', 9, 'bold', gris); parrafo(k.notas, 10); }

  // Firma y verificación (al pie de la última página)
  const yf = H - 72;
  if (doc.firma_img) { try { pdf.addImage(doc.firma_img, 'PNG', W - M - 70, yf, 60, 22); } catch (e) { /* sin imagen */ } }
  pdf.setDrawColor(...gris).setLineWidth(0.3).line(W - M - 75, yf + 24, W - M - 5, yf + 24);
  pdf.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...azul).text(k.firmante.nombre || '', W - M - 40, yf + 29, { align: 'center' });
  pdf.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...gris);
  [k.firmante.titulo, k.firmante.rut ? 'RUT ' + k.firmante.rut : ''].filter(Boolean).forEach((l, i) => pdf.text(l, W - M - 40, yf + 33.5 + i * 4, { align: 'center' }));

  const url = urlVerificar(doc.codigo);
  const qr = await qrDataURL(url);
  const yq = H - 36;
  pdf.addImage(qr, 'PNG', M, yq - 2, 24, 24);
  pdf.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...azul).text('Documento firmado electrónicamente', M + 28, yq + 2);
  pdf.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...gris);
  [`Firma electrónica simple (Ley 19.799) de ${k.firmante.nombre}, ${new Date(k.emitido || doc.fecha).toLocaleString('es-CL')}.`,
    `Código de verificación: ${doc.codigo}   ·   Verifique escaneando el QR o en:`,
    url,
    `Huella SHA-256: ${doc.hash}`].forEach((l, i) => pdf.text(pdf.splitTextToSize(l, W - 2 * M - 28)[0], M + 28, yq + 6.5 + i * 4));

  if (doc.anulado) {
    const n = pdf.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      pdf.setPage(i);
      pdf.setFont('helvetica', 'bold').setFontSize(70).setTextColor(192, 57, 43).text('ANULADO', W / 2, H / 2, { align: 'center', angle: 30 });
    }
  }
  return pdf;
}

export const nombreArchivo = d => `${d.tipo}-${d.folio ?? d.codigo}-${(d.contenido?.paciente?.nombre || 'paciente').replace(/[^\w-]+/g, '_')}.pdf`;
