const { chromium } = require('playwright');
const fs = require('fs');
const CLIENTE = fs.readFileSync('' + __dirname + '/cliente-falso.js', 'utf8');
const BASE = 'http://localhost:8765/app/';
(async () => {
  const b = await chromium.launch(); const errs = [];
  const nuevo = async (user) => {
    const ctx = await b.newContext({ bypassCSP: true, viewport: { width: 1280, height: 860 }, acceptDownloads: true });
    await ctx.route('**/app/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: CLIENTE }));
    await ctx.route('**/app/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace("SUPABASE_URL = ''", "SUPABASE_URL = 'http://fake'").replace("SUPABASE_ANON_KEY = ''", "SUPABASE_ANON_KEY = 'x'") }); });
    await ctx.addInitScript(u => localStorage.setItem('fake-user', JSON.stringify(u)), user);
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(user.id + ' ' + e.message)); p.on('console', m => m.type() === 'error' && !/Failed to fetch|ERR_INTERNET|net::/.test(m.text()) && errs.push(user.id + ' console ' + m.text()));
    p.on('dialog', d => d.accept());
    return { ctx, p };
  };
  const A = await nuevo({ id: 'u1', email: 'e@x.cl' });
  await A.p.goto(BASE); await A.p.waitForSelector('.columnas'); await A.p.waitForTimeout(1500);
  console.log('A estado:', await A.p.textContent('#estado-sync'));
  // A sin señal
  await A.ctx.setOffline(true); await A.p.waitForTimeout(300);
  console.log('A offline:', await A.p.textContent('#estado-sync'));
  await A.p.goto(BASE + '#/pacientes'); await A.p.click('a.item >> text=Luna'); await A.p.waitForSelector('#nueva-c');
  await A.p.click('#nueva-c'); await A.p.fill('input[name=motivo]', 'Consulta sin señal'); await A.p.click('#f-con button:has-text("Guardar")'); await A.p.waitForTimeout(400);
  await A.p.click('[data-t=documentos]'); await A.p.click('#n-receta'); await A.p.fill('[data-k=medicamento]', 'Meloxicam');
  const dl = A.p.waitForEvent('download'); await A.p.click('#firmar'); await dl; await A.p.waitForSelector('#f-env'); await A.p.click('#enviar'); await A.p.waitForTimeout(800);
  console.log('A aviso:', await A.p.textContent('#aviso'));
  // recargar sin señal
  await A.p.reload(); await A.p.waitForSelector('.pestanas', { timeout: 15000 });
  console.log('A tras recargar offline:', await A.p.textContent('#estado-sync'), '| docs:', await A.p.textContent('.pestanas'));
  // B crea paciente en línea
  const B = await nuevo({ id: 'u2', email: 'a@x.cl' });
  await B.p.goto(BASE + '#/pacientes'); await B.p.waitForSelector('#nuevo'); await B.p.waitForTimeout(1200); await B.p.click('#nuevo');
  await B.p.fill('input[name=t_nombre]', 'Ana'); await B.p.fill('input[name=nombre]', 'Kira'); await B.p.click('#f-pac button:has-text("Guardar")'); await B.p.waitForTimeout(2000);
  // A vuelve
  await A.ctx.setOffline(false); await A.p.waitForTimeout(4000);
  console.log('A en línea:', await A.p.textContent('#estado-sync'));
  await A.p.goto(BASE + '#/pacientes'); await A.p.waitForTimeout(500);
  console.log('A ve Kira:', await A.p.locator('a.item >> text=Kira').count());
  const est = await (await fetch('http://localhost:8799/estado')).json();
  console.log('servidor: consultas', est.db.consultas.map(c => c.motivo), 'docs', est.db.documentos.map(d => [d.tipo, d.folio, !!d.enviado_a || 'sin marca']), 'envios', est.llamadas.length, 'pacientes', est.db.pacientes.map(p => p.nombre));
  await A.p.goto(BASE + '#/paciente/p1?t=documentos'); await A.p.waitForTimeout(800);
  console.log('A doc:', (await A.p.textContent('.lista')).replace(/\s+/g, ' ').slice(0, 160));
  await A.p.screenshot({ path: '/tmp/t/sync.png' });
  console.log('ERRORES:', errs.length ? errs.join('\n') : 'ninguno'); await b.close();
})();
