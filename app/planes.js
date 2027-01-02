// Planes de SaVetia: qué incluye cada uno. La prueba gratis es incompleta y muestra qué se gana al pasar a un plan pagado.
// El plan de cada clínica lo cambia el vendedor en su panel (columna clinicas.plan y clinicas.plan_hasta).
import { VENTAS_WHATSAPP, VENTAS_CORREO } from './config.js';

export const ORDEN = ['Prueba', 'Básico', 'Profesional', 'Clínica plus'];
export const PRECIO = { 'Prueba': 0, 'Básico': 14990, 'Profesional': 24990, 'Clínica plus': 39990 }; // CLP netos al mes, pago mensual
// Suscripción por período: mientras más largo, menor el precio por mes. Valores netos (+ IVA), precio por mes.
export const PERIODOS = [
  { meses: 1, nombre: 'Mensual', corto: '1 mes' },
  { meses: 3, nombre: '3 meses', corto: '3 meses' },
  { meses: 6, nombre: '6 meses', corto: '6 meses' },
  { meses: 12, nombre: 'Anual', corto: '12 meses' }
];
export const PRECIO_MES = {
  'Básico': { 1: 14990, 3: 13490, 6: 12490, 12: 10990 },
  'Profesional': { 1: 24990, 3: 22490, 6: 20990, 12: 18990 },
  'Clínica plus': { 1: 39990, 3: 35990, 6: 33490, 12: 29990 }
};
export const precioMes = (plan, meses = 1) => PRECIO_MES[plan]?.[meses] ?? PRECIO[plan] ?? 0;
export const totalPeriodo = (plan, meses) => precioMes(plan, meses) * meses;
export const ahorro = (plan, meses) => Math.round((1 - precioMes(plan, meses) / precioMes(plan, 1)) * 100);

// Módulo del menú → plan mínimo que lo incluye.
export const MODULO = {
  agenda: 'Prueba', pacientes: 'Prueba', paciente: 'Prueba', recordatorios: 'Prueba', equipo: 'Prueba', clinica: 'Prueba',
  caja: 'Básico', inventario: 'Básico', panel: 'Básico',
  hospital: 'Profesional', peluqueria: 'Profesional', clientes: 'Profesional',
  compras: 'Clínica plus', turnos: 'Clínica plus', auditoria: 'Clínica plus'
};
// Límites de cada plan (Infinity = sin límite).
export const LIMITES = {
  'Prueba': { pacientes: 15, usuarios: 1 },
  'Básico': { pacientes: Infinity, usuarios: 2 },
  'Profesional': { pacientes: Infinity, usuarios: 6 },
  'Clínica plus': { pacientes: Infinity, usuarios: Infinity }
};
export const RESUMEN = {
  'Prueba': ['Agenda, fichas y recordatorios', 'Hasta 15 pacientes', '1 usuario'],
  'Básico': ['Todo lo de la prueba, sin límite de pacientes', 'Caja, cobros e inventario', 'Panel con números de la clínica', 'Hasta 2 usuarios'],
  'Profesional': ['Todo lo del Básico', 'Hospitalización y cirugías', 'Peluquería', 'Clientes: presupuestos, campañas y puntos', 'Hasta 6 usuarios'],
  'Clínica plus': ['Todo lo del Profesional', 'Compras y proveedores', 'Turnos del equipo', 'Auditoría de cambios', 'Usuarios sin límite']
};
export const NOMBRE_MODULO = { caja: 'Caja', inventario: 'Inventario', panel: 'Panel', hospital: 'Hospital', peluqueria: 'Peluquería', clientes: 'Clientes', compras: 'Compras', turnos: 'Turnos', auditoria: 'Auditoría' };

// Plan vigente de la clínica. Un plan vencido vuelve a la prueba. El modo de demostración muestra todo.
export function planDe(clinica, demo = false) {
  if (demo) { let v = null; try { v = localStorage.getItem('savetia-plan-demo'); } catch { /* */ } return ORDEN.includes(v) ? v : 'Clínica plus'; }
  const p = ORDEN.includes(clinica?.plan) ? clinica.plan : 'Prueba';
  if (p !== 'Prueba' && clinica?.plan_hasta && new Date(clinica.plan_hasta + 'T23:59:59') < new Date()) return 'Prueba';
  return p;
}
export const incluye = (plan, modulo) => ORDEN.indexOf(plan) >= ORDEN.indexOf(MODULO[modulo] || 'Prueba');
export const limite = (plan, que) => LIMITES[plan]?.[que] ?? Infinity;
export const vencido = clinica => !!(clinica?.plan && clinica.plan !== 'Prueba' && clinica.plan_hasta && new Date(clinica.plan_hasta + 'T23:59:59') < new Date());

const num = n => Number(n).toLocaleString('es-CL');
const escapar = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Enlace para pedir un plan: WhatsApp o correo de ventas (config.js).
export function enlacePedir(plan, clinica, meses = 1) {
  const per = PERIODOS.find(x => x.meses === meses) || PERIODOS[0];
  const texto = `Hola, soy de ${clinica?.nombre || 'una clínica'} y quiero contratar el plan ${plan} de SaVetia, pago ${({ 1: 'mensual', 3: 'trimestral', 6: 'semestral', 12: 'anual' })[per.meses]} ($${num(totalPeriodo(plan, meses))} + IVA).`;
  if (VENTAS_WHATSAPP) return 'https://wa.me/' + String(VENTAS_WHATSAPP).replace(/\D/g, '') + '?text=' + encodeURIComponent(texto);
  if (VENTAS_CORREO) return 'mailto:' + VENTAS_CORREO + '?subject=' + encodeURIComponent('Plan ' + plan + ' de SaVetia') + '&body=' + encodeURIComponent(texto + '\n\nMi nombre y teléfono: ');
  return '';
}

// Tarjetas de los planes pagados, con el que se necesita destacado y un selector de período.
export function tarjetasPlanes(actual, necesario, clinica, meses = 12, pagar = false) {
  const tarjeta = p => {
    const href = enlacePedir(p, clinica, meses);
    const es = p === actual, a = ahorro(p, meses);
    return `<div class="plan-tarjeta${p === necesario ? ' destacado' : ''}${es ? ' actual' : ''}">
      ${p === necesario ? '<span class="chip confirmada">Recomendado</span>' : es ? '<span class="chip">Tu plan</span>' : ''}
      <h3>${p}</h3>
      <p class="plan-precio">$${num(precioMes(p, meses))} <span>+ IVA al mes</span></p>
      <p class="plan-total">${meses > 1 ? `${a ? `<s>$${num(precioMes(p, 1))}</s> <b class="ahorro">Ahorras ${a}%</b><br>` : ''}Pagas $${num(totalPeriodo(p, meses))} + IVA cada ${meses} meses` : 'Pago mes a mes, sin permanencia'}</p>
      <ul>${RESUMEN[p].map(x => `<li>${escapar(x)}</li>`).join('')}</ul>
      ${pagar ? `<button type="button" class="btn${p === necesario || es ? '' : ' sec'}" data-pagar="${p}" data-meses="${meses}">${es ? 'Renovar' : 'Pagar'} $${num(Math.round(totalPeriodo(p, meses) * 1.19))} <span class="sutil-claro">IVA incl.</span></button>
        <p class="plan-mp">Pago seguro con Mercado Pago · se activa al tiro</p>` : es ? '' : href ? `<a class="btn${p === necesario ? '' : ' sec'}" href="${href}" target="_blank" rel="noopener">Quiero el plan ${p}</a>` : '<p class="sutil">Pídelo a quien te dio acceso a SaVetia.</p>'}
    </div>`;
  };
  return `<div class="periodos" role="group" aria-label="Período de pago">${PERIODOS.map(x => `<button type="button" class="${x.meses === meses ? 'activo' : ''}" data-meses="${x.meses}">${x.nombre}${x.meses > 1 ? `<small>-${ahorro('Profesional', x.meses)}%</small>` : ''}</button>`).join('')}</div>
    <div class="planes" data-con-pago="${pagar ? 1 : ''}">${ORDEN.slice(1).map(tarjeta).join('')}</div>`;
}
// Activa el selector de período dentro de un contenedor ya pintado.
export function activarPeriodos(raiz, actual, necesario, clinica) {
  raiz.querySelectorAll('.periodos [data-meses]').forEach(b => b.onclick = () => {
    const caja = b.closest('.periodos').parentElement;
    const pagar = b.closest('.periodos').nextElementSibling?.dataset.conPago === '1';
    const nuevo = document.createElement('div'); nuevo.innerHTML = tarjetasPlanes(actual, necesario, clinica, Number(b.dataset.meses), pagar);
    b.closest('.periodos').nextElementSibling.replaceWith(nuevo.children[1]);
    b.closest('.periodos').replaceWith(nuevo.children[0]);
    activarPeriodos(caja, actual, necesario, clinica);
  });
}

// Pantalla de un módulo que no está en el plan.
export function pantallaBloqueada(modulo, actual, clinica, nombre = NOMBRE_MODULO[modulo], pagar = false) {
  const necesario = MODULO[modulo];
  return `<div class="cabecera"><h1>${nombre || 'Módulo'}</h1></div>
    <div class="tarjeta plan-aviso"><p><b>🔒 ${nombre || 'Esto'} ${/s$| y /.test(nombre || '') ? 'vienen' : 'viene'} en el plan ${necesario}.</b></p>
    <p class="sutil">${vencido(clinica) ? `Tu plan ${escapar(clinica.plan)} venció; mientras tanto la clínica funciona como prueba gratis. ` : actual === 'Prueba' ? 'Estás usando la prueba gratis de SaVetia. ' : `Tu plan actual es ${actual}. `}Tus datos quedan guardados: al cambiar de plan se activa al tiro, sin reinstalar nada.</p></div>
    ${tarjetasPlanes(actual, necesario, clinica, 12, pagar)}`;
}

// Diálogo cuando se llega a un límite (pacientes o usuarios).
export function textoLimite(que, plan) {
  const n = limite(plan, que);
  return que === 'pacientes'
    ? `La prueba gratis permite hasta ${n} pacientes. Para registrar más, pasa a un plan pagado: tus fichas se mantienen.`
    : `Tu plan ${plan} permite hasta ${n} usuario${n === 1 ? '' : 's'}. Para sumar más personas al equipo, cambia de plan.`;
}
