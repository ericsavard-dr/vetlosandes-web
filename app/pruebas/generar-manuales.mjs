import { createRequire } from 'module'; const { chromium } = createRequire('/tmp/vozt/x.js')('playwright');
import fs from 'fs';
const { NIVELES, temasDe } = await import('/home/user/vetlosandes-web/app/instrucciones.js');
const logo = fs.readFileSync('/home/user/vetlosandes-web/app/iconos/savetia-logo.svg', 'utf8');
const ARCH = { admin: 'administrador', veterinario: 'veterinario', recepcion: 'recepcion', tutor: 'tutor', vendedor: 'dueno' };
const TITULO = { admin: 'Manual del Administrador', veterinario: 'Manual del Veterinario', recepcion: 'Manual de Recepción', tutor: 'Manual del Tutor', vendedor: 'Manual del Dueño de SaVetia' };
const css = `@page{size:A4;margin:18mm 16mm 20mm}
*{box-sizing:border-box}body{font-family:Inter,'Segoe UI',Arial,sans-serif;color:#34323d;margin:0;font-size:11pt;line-height:1.5}
.portada{height:257mm;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;page-break-after:always;
 background:linear-gradient(160deg,#effaf8 0%,#eef8fb 55%,#dcf3ee 100%);border-radius:10mm;margin:-2mm}
.portada svg{width:62mm;height:auto}
.portada h1{font-size:28pt;color:#16607e;margin:14mm 0 4mm}
.portada .sub{font-size:13pt;color:#2a5f59;max-width:130mm}
.portada .pie{margin-top:22mm;font-size:10pt;color:#75717f}
.cinta{height:4px;background:linear-gradient(90deg,#2ab7c4,#1b93b3,#16607e);border-radius:2px;margin:0 0 6mm}
h2{color:#16607e;font-size:14pt;margin:8mm 0 3mm;padding-left:3mm;border-left:4px solid #1b93b3;page-break-after:avoid}
.intro{background:#eef8fb;border:1px solid #d9f0f6;border-radius:4mm;padding:4mm 5mm;color:#2a5f59}
.tema{break-inside:avoid;margin-bottom:2mm}
ol{margin:0;padding-left:6mm}li{margin:1.5mm 0}b{color:#16607e}
.contacto{margin-top:10mm;padding:4mm 5mm;border-radius:4mm;background:#f8f4ee;font-size:10pt}`;
const b = await chromium.launch();
fs.mkdirSync('out', { recursive: true });
for (const nivel of Object.keys(NIVELES)) {
  const temas = temasDe(nivel);
  const html = `<!doctype html><html lang="es"><meta charset="utf-8"><style>${css}</style><body>
  <section class="portada">${logo}<h1>${TITULO[nivel]}</h1><p class="sub">${NIVELES[nivel].intro}</p><p class="pie">SaVetia · Administración veterinaria · Diciembre 2026</p></section>
  <div class="cinta"></div>
  <p class="intro">Este manual explica, paso a paso, cómo usar SaVetia con una cuenta de <b>${NIVELES[nivel].nombre}</b>. Las mismas instrucciones están dentro de la app, en <b>${nivel === 'tutor' ? 'Ayuda' : 'Instrucciones'}</b>.</p>
  ${temas.map(t => `<div class="tema"><h2>${t.titulo}</h2><ol>${t.lineas.map(l => `<li>${l}</li>`).join('')}</ol></div>`).join('')}
  <div class="contacto"><b>App:</b> https://ericsavard-dr.github.io/savetia/ · <b>Contacto SaVetia:</b> savetia.app@gmail.com</div>
  </body></html>`;
  const p = await b.newPage(); await p.setContent(html, { waitUntil: 'load' });
  await p.pdf({ path: `out/manual-${ARCH[nivel]}.pdf`, format: 'A4', printBackground: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="font-size:8pt;color:#75717f;width:100%;padding:0 16mm;display:flex;justify-content:space-between;font-family:Arial"><span>SaVetia · ${TITULO[nivel]}</span><span class="pageNumber"></span></div>`,
    margin: { top: '18mm', bottom: '20mm', left: '16mm', right: '16mm' } });
  await p.close();
}
await b.close();
