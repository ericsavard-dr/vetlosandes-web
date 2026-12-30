// ===== Portada: el logo aparece grande y vuela a la esquina =====
// Sale una vez por visita. Un toque o una tecla la salta.
const portadaLista=new Promise(lista=>{
  const raiz=document.documentElement,portada=document.querySelector('.portada');
  const terminar=()=>{raiz.classList.remove('intro');portada.remove();lista()};
  if(!raiz.classList.contains('intro')){portada.remove();lista();return}
  try{sessionStorage.setItem('vla_portada','1')}catch(e){}
  let ido=false;
  const volar=()=>{if(ido)return;ido=true;
    const op={duration:800,easing:'cubic-bezier(.6,0,.2,1)',fill:'forwards'};
    const vuelos=[['.portada-logo','.marca-emblema'],['.portada-letras','.marca-letras']].map(([de,a])=>{
      const e=document.querySelector(de);e.style.animation='none';
      const x=e.getBoundingClientRect(),y=document.querySelector(a).getBoundingClientRect();
      e.style.transformOrigin='0 0';
      return e.animate([{transform:'none'},{transform:`translate(${y.left-x.left}px,${y.top-x.top}px) scale(${y.width/x.width},${y.height/x.height})`}],op).finished});
    portada.querySelector('p').animate([{opacity:1},{opacity:0}],{duration:250,fill:'forwards'});
    portada.animate([{opacity:1},{opacity:0}],{duration:600,delay:150,fill:'forwards',pseudoElement:'::before'});
    Promise.all(vuelos).then(terminar,terminar)};
  portada.addEventListener('click',volar);addEventListener('keydown',volar,{once:true});setTimeout(volar,2200);
});

// ===== Menú en tablet y celular =====
{const links=document.getElementById('links'),btn=document.getElementById('menuBtn');
  const poner=v=>{links.classList.toggle('abierto',v);btn.setAttribute('aria-expanded',v)};
  btn.onclick=()=>poner(!links.classList.contains('abierto'));
  links.addEventListener('click',e=>{if(e.target.closest('a'))poner(false)});
  document.addEventListener('click',e=>{if(!e.target.closest('.barra'))poner(false)});
  addEventListener('keydown',e=>{if(e.key==='Escape')poner(false)});}

// ===== Horario de hoy, en hora de Chile =====
{const el=document.getElementById('hoy');
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Santiago',weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  const dia=p.weekday,h=+p.hour,sab=dia==='Sat',dom=dia==='Sun',cierra=sab?18:20;
  el.textContent=dom?'Los domingos no abrimos. El lunes atendemos desde las 9:00.'
    :h>=cierra?(sab?'Ya cerramos por hoy. El lunes atendemos desde las 9:00.':'Ya cerramos por hoy. Mañana atendemos desde las 9:00.')
    :sab?'Hoy sábado: 9:00 a 13:00 y 16:00 a 18:00':'Hoy: 9:00 a 20:00 (festivos, cerrado)';
  el.classList.toggle('no',dom||h>=cierra);
  const fila=document.querySelector('[data-dia="'+(dom?'dom':sab?'sab':'sem')+'"]');if(fila)fila.classList.add('es-hoy');}

// ===== Conversación de ejemplo con Miko =====
{const caja=document.getElementById('demoMiko'),ms=[...caja.children];
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    let t=0,n=0;
    const paso=()=>{if(n===0){ms.forEach((m,i)=>m.classList.toggle('falta',i>2));n=3;t=setTimeout(paso,1700);return}
      if(n<ms.length){const m=ms[n];m.classList.add('nuevo');m.classList.remove('falta');void m.offsetWidth;m.classList.remove('nuevo');n++;t=setTimeout(paso,n===ms.length?6500:1700)}
      else{n=0;t=setTimeout(paso,300)}};
    new IntersectionObserver(es=>{clearTimeout(t);if(es[0].isIntersecting)paso()},{threshold:.3}).observe(caja)}
  document.getElementById('abrirMikoBtn').onclick=()=>document.getElementById('chatAbrir').click();}

// El botón flotante de Miko aparece cuando el Miko de la portada ya no se ve.
new IntersectionObserver(es=>document.body.classList.toggle('en-inicio',es[0].isIntersecting)).observe(document.getElementById('mikoCuerpo'));

// ===== Reservas de consultas =====
// Cuando esté listo el Google Apps Script, pega aquí su URL (termina en /exec).
const RESERVAS_API='https://script.google.com/macros/s/AKfycby4n3rGLLO6rFHIG9yQLbvT-X_MTYdn8NcSyFuOwx1yq1DHap20Y3evJR--HT1EzsfF/exec';
const CLINICA_WSP='56974777300';
const H_ERIC=[['09:00','13:00'],['14:00','18:00']],H_ARL=[['13:00','20:00']];
const HORARIOS={'Eric Savard':{1:H_ERIC,2:H_ERIC,3:H_ERIC,4:H_ERIC,5:H_ERIC,6:[['09:00','13:00']]},'Arlette Borie':{1:H_ARL,2:H_ARL,3:H_ARL,4:H_ARL,5:H_ARL,6:[['16:00','18:00']]}};
const fR=document.getElementById('fReserva'),rFecha=document.getElementById('rFecha'),rHoras=document.getElementById('rHoras'),rMsg=document.getElementById('rMsg'),rBtn=document.getElementById('rBtn');
let horaSel='';
const pad=n=>String(n).padStart(2,'0');
const hoyLocal=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
rFecha.min=hoyLocal();
function bloques(fecha,vet){const [y,m,d]=fecha.split('-').map(Number);const dia=new Date(y,m-1,d).getDay();const out=[];
  ((HORARIOS[vet]||{})[dia]||[]).forEach(([a,b])=>{let [h,mi]=a.split(':').map(Number);const [hb,mb]=b.split(':').map(Number);
    while(h*60+mi+30<=hb*60+mb){out.push(pad(h)+':'+pad(mi));mi+=30;if(mi>=60){h++;mi-=60}}});return out}
async function ocupadas(vet,fecha){if(!RESERVAS_API)return[];
  try{const r=await fetch(RESERVAS_API+'?vet='+encodeURIComponent(vet)+'&fecha='+fecha);const j=await r.json();return j.ocupadas||[]}catch(e){return[]}}
async function pintarHoras(){horaSel='';const fecha=rFecha.value;rHoras.innerHTML='';
  if(!fecha){rHoras.innerHTML='<p class="ayuda">Elige un día para ver las horas.</p>';return}
  const lista=bloques(fecha,fR.vet.value);if(!lista.length){rHoras.innerHTML='<p class="ayuda">Ese día no atendemos consultas. Prueba otro día.</p>';return}
  rHoras.innerHTML='<p class="ayuda">Buscando horas libres…</p>';
  const vet=fR.vet.value,occ=await ocupadas(vet,fecha);const ahora=new Date();
  rHoras.innerHTML='';lista.forEach(h=>{const b=document.createElement('button');b.type='button';b.textContent=h;
    const [y,m,d]=fecha.split('-').map(Number);const [hh,mm]=h.split(':').map(Number);
    b.disabled=occ.includes(h)||new Date(y,m-1,d,hh,mm)<=ahora;
    b.onclick=()=>{rHoras.querySelectorAll('button').forEach(x=>x.classList.remove('sel'));b.classList.add('sel');horaSel=h};rHoras.appendChild(b)})}
rFecha.addEventListener('change',pintarHoras);fR.querySelectorAll('input[name=vet]').forEach(i=>i.addEventListener('change',pintarHoras));
function fechaLarga(f){const [y,m,d]=f.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('es-CL',{weekday:'long',day:'numeric',month:'long'})}
fR.addEventListener('submit',async ev=>{ev.preventDefault();rMsg.className='rmsg';
  const d=Object.fromEntries(new FormData(fR));d.hora=horaSel;
  d.ofertas=d.ofertas==='si'?'si':'no';
  if(!d.fecha||!d.hora||!d.tutor.trim()||!d.fono.trim()||!d.mascota.trim()||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo||'')){rMsg.className='rmsg err';rMsg.textContent='Completa día, hora, tu nombre, WhatsApp, correo y el nombre de la mascota.';return}
  const texto='Hola, les escribo desde la página web de Veterinaria Los Andes. Reservé una consulta:\n• Veterinario: '+d.vet+'\n• Día: '+fechaLarga(d.fecha)+' a las '+d.hora+'\n• Mascota: '+d.mascota+' ('+d.especie+')\n• Tutor: '+d.tutor+' · '+d.fono+' · '+d.correo+(d.motivo?'\n• Motivo: '+d.motivo:'');
  const linkWsp='https://wa.me/'+CLINICA_WSP+'?text='+encodeURIComponent(texto);
  const aviso=document.createElement('a');aviso.className='btn';aviso.href=linkWsp;aviso.target='_blank';aviso.rel='noopener';aviso.innerHTML='<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg> Enviar aviso por WhatsApp';
  if(!RESERVAS_API){rMsg.className='rmsg ok';rMsg.textContent='Último paso: envíanos el aviso por WhatsApp y te confirmamos la hora.';rMsg.append(document.createElement('br'),aviso);return}
  rBtn.disabled=true;rBtn.textContent='Reservando…';
  try{const r=await fetch(RESERVAS_API,{method:'POST',body:JSON.stringify(d)});const j=await r.json();
    if(j.ok){rMsg.className='rmsg ok';rMsg.textContent='¡Listo! Tu consulta quedó reservada para el '+fechaLarga(d.fecha)+' a las '+d.hora+'. Envíanos el aviso por WhatsApp para dejarla confirmada.';rMsg.append(document.createElement('br'),aviso);fR.reset();pintarHoras()}
    else{rMsg.className='rmsg err';rMsg.textContent=j.error||'Esa hora ya no está disponible. Elige otra.';pintarHoras()}}
  catch(e){rMsg.className='rmsg err';rMsg.textContent='No pudimos reservar. Escríbenos por WhatsApp.';rMsg.append(document.createElement('br'),aviso)}
  rBtn.disabled=false;rBtn.textContent='Confirmar reserva'});

// ===== Miko =====
(function(){const m=document.getElementById('miko');if(!m)return;
  const mov=m.querySelector('.miko-mov'),paso=document.getElementById('mikoPaso');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sentar=()=>{m.classList.remove('camina');m.classList.add('sentado');setTimeout(()=>m.classList.add('habla'),450)};
  if(reduce||!mov.animate){sentar();return}
  const caminar=()=>{const r=m.getBoundingClientRect();const dx=Math.max(innerWidth-r.left+40,260);
    const dur=Math.max(1800,dx/0.2);let f=0;
    m.classList.add('camina');
    const reloj=setInterval(()=>{f=(f+1)%12;paso.style.backgroundPosition=(f*100/11)+'% 0'},80);
    const an=mov.animate([{transform:'translateX('+dx+'px)'},{transform:'translateX(0)'}],{duration:dur,easing:'cubic-bezier(.2,0,.45,1)'});
    an.onfinish=()=>{clearInterval(reloj);sentar()}};
  const pre=new Image();pre.onload=()=>portadaLista.then(()=>setTimeout(caminar,300));pre.onerror=sentar;pre.src='img/miko-camina.webp';
  document.getElementById('mikoGlobo').addEventListener('click',()=>{if(window.abrirMiko)abrirMiko()});
  document.getElementById('mikoCuerpo').addEventListener('click',()=>{if(!m.classList.contains('sentado'))return;setTimeout(()=>{if(window.abrirMiko)abrirMiko()},700);
    m.classList.remove('feliz');void m.offsetWidth;m.classList.add('feliz','habla');clearTimeout(m._t);m._t=setTimeout(()=>m.classList.remove('feliz'),1100)});
})();

// ===== Fotos en grande =====
(function(){const fotos=[...document.querySelectorAll('.zoom')];if(!fotos.length)return;
  const lb=document.getElementById('lb'),img=document.getElementById('lbImg'),txt=document.getElementById('lbTxt'),num=document.getElementById('lbNum');
  let i=0,ultimo=null;
  const src=el=>el.dataset.src||el.currentSrc||el.src,alt=el=>el.dataset.alt||el.alt||'';
  function ver(n){i=(n+fotos.length)%fotos.length;const el=fotos[i];img.src=src(el);img.alt=alt(el);txt.textContent=alt(el);num.textContent=(i+1)+' / '+fotos.length;
    img.style.animation='none';img.offsetWidth;img.style.animation=''}
  function abrir(n){ultimo=document.activeElement;lb.hidden=false;document.body.style.overflow='hidden';ver(n);document.getElementById('lbX').focus()}
  function cerrar(){lb.hidden=true;document.body.style.overflow='';if(ultimo)ultimo.focus()}
  fotos.forEach((el,n)=>{el.addEventListener('click',e=>{e.preventDefault();abrir(n)});
    el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();abrir(n)}})});
  img.onclick=()=>ver(i+1);
  document.getElementById('lbNext').onclick=()=>ver(i+1);document.getElementById('lbPrev').onclick=()=>ver(i-1);
  document.getElementById('lbX').onclick=cerrar;
  lb.addEventListener('click',e=>{if(e.target===lb)cerrar()});
  addEventListener('keydown',e=>{if(lb.hidden)return;if(e.key==='Escape')cerrar();if(e.key==='ArrowRight')ver(i+1);if(e.key==='ArrowLeft')ver(i-1)});
  let x0=null;lb.addEventListener('touchstart',e=>{x0=e.touches[0].clientX},{passive:true});
  lb.addEventListener('touchend',e=>{if(x0===null)return;const dx=e.changedTouches[0].clientX-x0;if(Math.abs(dx)>50)ver(i+(dx<0?1:-1));x0=null});
})();

// ===== Pop-up de inscripción =====
(function(){const pop=document.getElementById('pop'),f=document.getElementById('fPop'),msg=document.getElementById('popMsg'),btn=document.getElementById('popBtn');
  const CLAVE='vla_inscripcion',DIAS=30;
  try{const v=JSON.parse(localStorage.getItem(CLAVE)||'null');if(v&&(v.estado==='ok'||Date.now()-v.t<DIAS*864e5))return}catch(e){}
  const guardar=estado=>{try{localStorage.setItem(CLAVE,JSON.stringify({estado,t:Date.now()}))}catch(e){}};
  const cerrar=estado=>{pop.hidden=true;document.body.style.overflow='';guardar(estado)};
  const mostrar=()=>{if(!document.getElementById('lb').hidden||document.body.classList.contains('chat-abierto'))return setTimeout(mostrar,8000);pop.hidden=false;document.body.style.overflow='hidden'};
  fetch(RESERVAS_API+'?accion=version').then(r=>r.json()).then(j=>{if(j&&j.suscripcion)setTimeout(mostrar,25000)}).catch(()=>{});
  document.getElementById('popX').onclick=()=>cerrar('cerrado');document.getElementById('popNo').onclick=()=>cerrar('cerrado');
  pop.addEventListener('click',e=>{if(e.target===pop)cerrar('cerrado')});
  addEventListener('keydown',e=>{if(e.key==='Escape'&&!pop.hidden)cerrar('cerrado')});
  f.addEventListener('submit',async e=>{e.preventDefault();msg.className='rmsg';
    const d=Object.fromEntries(new FormData(f));d.tipo='suscripcion';d.acepta=d.acepta==='si'?'si':'no';
    if(!(d.nombre||'').trim()||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo||'')){msg.className='rmsg err';msg.textContent='Escribe tu nombre y un correo válido.';return}
    if(d.acepta!=='si'){msg.className='rmsg err';msg.textContent='Marca la casilla para aceptar recibir información.';return}
    btn.disabled=true;btn.textContent='Enviando…';
    try{const r=await fetch(RESERVAS_API,{method:'POST',body:JSON.stringify(d)});const j=await r.json();
      if(j.ok){guardar('ok');f.innerHTML='<p class="rmsg ok" style="font-size:1.05rem">¡Gracias'+(d.nombre?', '+d.nombre.trim().split(' ')[0].replace(/[<>&"]/g,''):'')+'! Ya estás inscrito. Revisa tu correo: te enviamos un mensaje de bienvenida.</p>';setTimeout(()=>cerrar('ok'),3500);return}
      msg.className='rmsg err';msg.textContent=j.error||'No pudimos inscribirte. Intenta de nuevo.'}
    catch(err){msg.className='rmsg err';msg.textContent='No pudimos inscribirte. Revisa tu conexión e intenta de nuevo.'}
    btn.disabled=false;btn.textContent='Inscribirme'});
})();

// ===== Doctores que entran (cuadros del GIF) =====
(function(){const els=[...document.querySelectorAll('.anim')];if(!els.length)return;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ritmo={eric:105,raul:105,arl:120},espera={eric:0,arl:350,raul:700};
  function preparar(el){const sp=el.querySelector('.anim-sp'),W=+el.dataset.w,H=+el.dataset.h,cx=+el.dataset.cx;
    const k=el.clientHeight/H;sp.style.height=el.clientHeight+'px';sp.style.width=(W*k)+'px';
    sp.style.left='calc(50% - '+(cx*k)+'px)';sp.style.backgroundImage='url('+el.dataset.src+')';return sp}
  const cuadro=(sp,f)=>sp.style.backgroundPosition=(f*100/11)+'% 0';
  els.forEach(el=>{const sp=preparar(el);const n=(el.className.match(/anim-(\w+)/)||[])[1];
    const img=new Image();img.src=el.dataset.src;
    if(reduce){cuadro(sp,11);el.classList.add('listo');return}
    cuadro(sp,0);
    const io=new IntersectionObserver(es=>{if(!es[0].isIntersecting)return;io.disconnect();
      const play=()=>setTimeout(()=>{el.classList.add('listo');let f=0;const t=setInterval(()=>{f++;cuadro(sp,f);if(f>=11)clearInterval(t)},ritmo[n]||110)},espera[n]||0);
      img.complete?play():img.onload=play},{threshold:.35});
    io.observe(el)});
  addEventListener('resize',()=>els.forEach(preparar));
})();

document.getElementById('anio').textContent=new Date().getFullYear();
