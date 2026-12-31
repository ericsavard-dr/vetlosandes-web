// Miko · asistente veterinario de orientación (árbol de decisiones, sin IA ni costos).
// Para editar textos: cada paso tiene t (mensajes), o (opciones [texto, siguiente paso]) o r (resultado).
(function(){
const FONO='+56 9 7477 7300', TEL='tel:+56974777300', WSP='56974777300';

// ---------- Resultados ----------
// nivel: urg (llamar ya) · hoy (atención el mismo día) · consulta (agendar)
const R={
 // Urgencias
 convulsion:{nivel:'urg',titulo:'Convulsiones',causas:'epilepsia, intoxicación, golpe en la cabeza, azúcar baja o problemas de hígado.',tips:['No acerques las manos a su boca: puede morderte sin darse cuenta.','Aleja muebles y objetos para que no se golpee.','Mide cuánto dura: si pasa de 5 minutos, ven de inmediato.']},
 trauma:{nivel:'urg',titulo:'Atropello, golpe fuerte o caída',causas:'fracturas, sangrado interno o lesiones de columna que no siempre se ven por fuera.',tips:['Muévelo con cuidado sobre una superficie firme, como una tabla o una manta estirada.','Aunque se vea bien, puede tener lesiones internas: debe revisarlo un veterinario.','Si tiene dolor, puede morder: cubre su hocico con suavidad solo si respira bien.']},
 respira:{nivel:'urg',titulo:'Dificultad para respirar',causas:'problemas del corazón, líquido en el pulmón, asma, obstrucción o golpe de calor.',tips:['Mantenlo tranquilo y en un lugar fresco y ventilado.','No lo obligues a caminar: tráelo en brazos o en su caja.','Un gato que respira con la boca abierta siempre es urgencia.']},
 sangrado:{nivel:'urg',titulo:'Sangrado abundante',causas:'heridas profundas, cortes en almohadillas o vasos sanguíneos rotos.',tips:['Presiona la herida con un paño limpio y no lo sueltes para mirar.','Si el paño se empapa, pon otro encima sin quitar el primero.']},
 colapso:{nivel:'urg',titulo:'Desmayo o no responde',causas:'problemas del corazón, shock, intoxicación o azúcar baja.',tips:['Revisa si respira y mantenlo de costado.','Tráelo de inmediato: cada minuto cuenta.']},
 torsion:{nivel:'urg',titulo:'Guata hinchada e intenta vomitar sin poder',causas:'posible torsión gástrica, sobre todo en perros grandes. Es una emergencia que se opera.',tips:['No le des agua ni comida.','Ven de inmediato: es una de las urgencias más graves en perros.']},
 calor:{nivel:'urg',titulo:'Golpe de calor',causas:'exposición al sol, autos cerrados o ejercicio con calor.',tips:['Enfríalo rápido: mójalo con el agua más fría que tengas a mano.','Ponlo frente a un ventilador o aire acondicionado.','Enfríalo antes de subirlo al auto y mantén el aire corriendo en el viaje.']},
 parto:{nivel:'urg',titulo:'Parto complicado',causas:'cría atascada, contracciones débiles o cría muy grande.',tips:['No tires de la cría.','Ven con la madre y las crías que ya nacieron, abrigadas.']},
 toxico:{nivel:'urg',titulo:'Posible intoxicación',causas:'muchos de estos productos dañan el riñón, el hígado o la sangre, aunque al principio se vea bien.',tips:['No le provoques el vómito sin que te lo indique un veterinario.','Trae el envase o una foto del producto y calcula cuánto comió.','No le des leche ni remedios caseros.']},
 columna:{nivel:'urg',titulo:'No puede mover las patas traseras',causas:'hernia de disco, golpe en la columna o coágulo (en gatos).',tips:['Muévelo lo menos posible, sobre una superficie firme.','No le des analgésicos de personas.']},
 obstruccion:{nivel:'urg',titulo:'Hace fuerza y no sale orina',causas:'obstrucción urinaria por cálculos o tapones, muy común en gatos machos. Sin atención puede ser mortal en pocos días.',tips:['No esperes a mañana.','Si no estás seguro de si es para orinar o defecar, igual tráelo.']},
 conejo:{nivel:'urg',titulo:'Conejo que no come o no hace fecas',causas:'estasis gastrointestinal: el intestino del conejo se detiene y puede empeorar en horas.',tips:['Ofrécele heno fresco y agua.','Si lleva más de 4 horas sin comer o sin hacer fecas, debe verlo un veterinario.']},
 ojoFuera:{nivel:'urg',titulo:'Ojo fuera de su lugar',causas:'golpe o presión fuerte, más común en razas de hocico corto.',tips:['Cubre el ojo con un paño limpio mojado en suero o agua.','Evita que se rasque.']},
 hinchazon:{nivel:'urg',titulo:'Hinchazón de cara con dificultad para respirar',causas:'reacción alérgica fuerte, por ejemplo a una picadura de abeja o a un medicamento.',tips:['Mantenlo tranquilo y ven de inmediato.']},
 sangreGI:{nivel:'urg',titulo:'Vómito con sangre o heces negras',causas:'úlceras, intoxicación con veneno para ratas, cuerpo extraño o infecciones graves.',tips:['Junta una muestra o una foto para mostrarla.','No le des comida mientras vienes.']},
 decaidoGI:{nivel:'urg',titulo:'Vómitos o diarrea con decaimiento fuerte',causas:'deshidratación, infección grave, cuerpo extraño o intoxicación.',tips:['Tráelo abrigado y lo antes posible.']},
 objetoGrave:{nivel:'urg',titulo:'Comió un objeto y vomita o no puede defecar',causas:'el objeto puede estar tapando el estómago o el intestino.',tips:['No le des laxantes ni aceite.','Tenemos imagenología para ver dónde está el objeto.']},
 piometra:{nivel:'urg',titulo:'Hembra con secreción vaginal y decaída',causas:'posible piometra, una infección grave del útero en hembras no esterilizadas. Suele requerir cirugía.',tips:['Fíjate si toma mucha agua: es una señal frecuente.','Ven de inmediato: es una emergencia médica.']},

 // Atención el mismo día
 cachorroGI:{nivel:'hoy',titulo:'Cachorro con vómitos o diarrea',causas:'en cachorros sin vacunas al día, sobre todo entre las 6 y 20 semanas, puede ser parvovirus o distemper, que avanzan rápido. También parásitos o cambio de comida.',tips:['Mantenlo lejos de otros perros.','Dale agua en poca cantidad y seguido.']},
 aguaGI:{nivel:'hoy',titulo:'Vomita hasta el agua',causas:'gastritis, infección, cuerpo extraño o pancreatitis. Si no retiene líquido se deshidrata rápido.',tips:['Retira la comida unas horas y ofrece agua en sorbos pequeños.','Si aparece sangre o decaimiento, es urgencia.']},
 largoGI:{nivel:'hoy',titulo:'Vómitos o diarrea de más de 24 horas',causas:'parásitos, infecciones, gastritis, cuerpo extraño, pancreatitis o problemas de hígado o riñón.',tips:['No le des medicamentos de personas.','Si puedes, toma una foto de las heces o del vómito.']},
 sinComer:{nivel:'hoy',titulo:'Varios días sin comer',causas:'fiebre, dolor, problemas dentales, infecciones (incluidas las que transmiten las garrapatas), o enfermedades de riñón o hígado.',tips:['Ofrécele algo muy apetitoso, como pollo cocido sin sal.','Anota si toma agua y si orina normal.']},
 gatoSinComer:{nivel:'hoy',titulo:'Gato sin comer',causas:'en gatos, dejar de comer varios días seguidos puede dañar el hígado (lipidosis hepática), por eso conviene consultar pronto. Puede deberse a estrés, dientes, infecciones o problemas urinarios.',tips:['Ofrécele comida húmeda tibia.','No esperes a que pasen más días.']},
 fiebre:{nivel:'hoy',titulo:'Decaído con fiebre, temblores o dolor',causas:'infecciones, dolor articular o abdominal, o enfermedades transmitidas por garrapatas.',tips:['No le des paracetamol ni ibuprofeno: son tóxicos para perros y gatos.']},
 fractura:{nivel:'hoy',titulo:'No apoya la pata o está deformada',causas:'posible fractura, luxación o rotura de ligamentos. Nuestro traumatólogo, el Dr. Raúl Vallejos, evalúa estos casos.',tips:['Limita su movimiento: en brazos o en caja.','No le pongas vendajes apretados.']},
 mordedura:{nivel:'hoy',titulo:'Mordedura de otro animal',causas:'las mordeduras parecen pequeñas por fuera, pero suelen infectarse por dentro.',tips:['Lava con suero fisiológico o agua limpia.','No le pongas cremas ni alcohol.']},
 corazon:{nivel:'hoy',titulo:'Tos y se cansa rápido',causas:'en perros mayores puede ser un problema del corazón. También bronquitis o parásitos del pulmón.',tips:['Evita el ejercicio intenso hasta que lo veamos.','Cuenta cuántas veces respira por minuto mientras duerme: más de 30 es señal de alerta.']},
 ojoGrave:{nivel:'hoy',titulo:'Ojo cerrado, muy rojo o golpeado',causas:'úlcera en la córnea, cuerpo extraño o glaucoma. El ojo puede dañarse rápido.',tips:['No le pongas gotas que tengas en casa.','Evita que se rasque: si tienes collar isabelino, pónselo.']},
 urinarioGato:{nivel:'hoy',titulo:'Gato que orina con sangre o muy seguido',causas:'cistitis, cálculos o infección. En gatos machos puede terminar en una obstrucción.',tips:['Fíjate si sale orina cada vez: si no sale, es urgencia.']},
 objeto:{nivel:'hoy',titulo:'Comió un objeto',causas:'puede pasar solo o quedar atascado en el estómago o el intestino.',tips:['No le provoques el vómito.','Tenemos imagenología para ver dónde está.']},
 planta:{nivel:'hoy',titulo:'Comió una planta o algo desconocido',causas:'algunas plantas y productos de limpieza son tóxicos.',tips:['Toma una foto de la planta o del envase.','No le provoques el vómito sin indicación.']},
 conejoResp:{nivel:'hoy',titulo:'Conejo con mocos o estornudos',causas:'en conejos, las infecciones respiratorias pueden complicarse rápido.',tips:['Mantenlo en un lugar sin corrientes de aire.']},
 alergia:{nivel:'hoy',titulo:'Hinchazón de cara u hocico',causas:'reacción alérgica, por ejemplo a una picadura de abeja.',tips:['Si empieza a costarle respirar, es urgencia: llama de inmediato.']},

 // Consulta agendada
 leveGI:{nivel:'consulta',titulo:'Vómitos o diarrea leves',causas:'cambio brusco de comida, comió basura o algo en mal estado, parásitos o estrés.',tips:['Dale agua fresca en poca cantidad y seguido.','No le des medicamentos de personas.','Si dura más de 24 horas o aparece sangre, escríbenos.']},
 decaidoLeve:{nivel:'consulta',titulo:'Está más tranquilo de lo normal',causas:'cansancio, calor, dolor leve o el inicio de alguna enfermedad.',tips:['Obsérvalo: si deja de comer o aparece fiebre, escríbenos el mismo día.']},
 cojera:{nivel:'consulta',titulo:'Cojera leve',causas:'esguince, uña rota, espina o golpe leve. Si se repite: ligamentos, displasia o artrosis, que evalúa nuestro traumatólogo, el Dr. Raúl Vallejos.',tips:['Revisa su almohadilla y entre los dedos.','Evita saltos y escaleras unos días.']},
 cojeraLarga:{nivel:'consulta',titulo:'Cojera que no se pasa',causas:'ligamento cruzado, displasia de cadera o codo, luxación de rótula o artrosis. El Dr. Raúl Vallejos, traumatólogo, evalúa estos casos.',tips:['Evita saltos y escaleras.','Graba un video de cómo camina para mostrarlo en la consulta.']},
 heridaChica:{nivel:'consulta',titulo:'Herida pequeña',causas:'rasguños, peleas o roces.',tips:['Lava con suero fisiológico.','Evita que se lama: puede infectarse.','Si se pone roja, caliente o con pus, escríbenos.']},
 picazon:{nivel:'consulta',titulo:'Picazón',causas:'pulgas, alergias (a la comida o al ambiente), sarna u hongos.',tips:['Revisa si hay pulgas o puntitos negros en la base de la cola.','Nunca uses antipulgas de perro en gatos: pueden ser tóxicos.']},
 pelo:{nivel:'consulta',titulo:'Caída de pelo o ronchas',causas:'hongos (la tiña se puede contagiar a las personas), sarna, alergias o problemas hormonales.',tips:['Lávate las manos después de tocarlo hasta que lo veamos.']},
 bulto:{nivel:'consulta',titulo:'Bulto o masa',causas:'quistes, lipomas (grasa) o tumores. Mientras antes se revise, mejor.',tips:['Mide el bulto o sácale una foto con una moneda al lado para ver si crece.']},
 garrapatas:{nivel:'consulta',titulo:'Garrapatas',causas:'las garrapatas pueden transmitir infecciones; en Chile se han encontrado bacterias del grupo Rickettsia en garrapatas de perros.',tips:['Retíralas con pinza, desde la cabeza y sin aplastarlas.','Fíjate si está decaído o con fiebre en las próximas semanas.']},
 tos:{nivel:'consulta',titulo:'Tos seca',causas:'traqueobronquitis infecciosa (tos de las perreras), colapso de tráquea o alergias. En gatos, asma felina.',tips:['Usa arnés en vez de collar.','Si le cuesta respirar o está decaído, es urgencia.']},
 estornudos:{nivel:'consulta',titulo:'Estornudos o mocos',causas:'rinitis, cuerpo extraño en la nariz, problemas dentales o, en gatos, el complejo respiratorio felino.',tips:['Limpia su nariz con suero.','Si deja de comer, escríbenos el mismo día.']},
 conjuntivitis:{nivel:'consulta',titulo:'Lagañas o secreción en el ojo',causas:'conjuntivitis, alergias o problemas del lagrimal.',tips:['Limpia con suero fisiológico y una gasa, de adentro hacia afuera.']},
 ojoOpaco:{nivel:'consulta',titulo:'Ojo opaco o azulado',causas:'cataratas, cambios por edad o glaucoma. Si además está rojo y le duele, debe verse hoy.',tips:['Fíjate si choca con objetos.']},
 otitis:{nivel:'consulta',titulo:'Sacude la cabeza o le huelen los oídos',causas:'otitis (infección del oído), ácaros u hongos.',tips:['No le metas cotonitos.','No uses gotas sin indicación: si el tímpano está roto, pueden dañarlo.']},
 otohematoma:{nivel:'consulta',titulo:'Oreja hinchada como un globo',causas:'otohematoma: un vaso se rompe por sacudir mucho la cabeza. Suele necesitar cirugía.',tips:['Tráelo pronto para tratar también la causa (casi siempre otitis).']},
 urinario:{nivel:'consulta',titulo:'Orina con sangre o muy seguido',causas:'infección urinaria, cálculos o cistitis.',tips:['Lleva una muestra de orina en un frasco limpio (de la primera de la mañana).']},
 bebeMucho:{nivel:'consulta',titulo:'Toma mucha agua y orina mucho',causas:'diabetes, problemas de riñón o de hormonas. En hembras sin esterilizar, también piometra.',tips:['Mide cuánta agua toma en un día.','Si es hembra sin esterilizar y está decaída, ven hoy.']},
 vacunas:{nivel:'consulta',titulo:'Vacunas',causas:null,info:'Vacunamos desde cachorros con todas las vacunas y su calendario. En Chile la vacuna antirrábica es obligatoria para perros y gatos: primera dosis a los 2 meses y refuerzo al año. Tráelo sano y con su carnet si tiene.',tips:[]},
 control:{nivel:'consulta',titulo:'Control sano',causas:null,info:'Un control al año (dos en mascotas mayores) detecta problemas a tiempo: peso, dientes, corazón, piel y más.',tips:[]},
 esteriliza:{nivel:'consulta',titulo:'Esterilización',causas:null,info:'Esterilizamos en nuestro pabellón. Primero hacemos una consulta y exámenes para operar con seguridad.',tips:[]},
 silvestre:{nivel:'hoy',titulo:'Animal silvestre herido',causas:null,info:'El SAG es la autoridad en fauna silvestre. Si el animal está herido o no puede moverse, avisa al SAG y llámanos: atendemos fauna silvestre. Si se ve sano, obsérvalo a distancia, no lo captures ni le des comida.',tips:[]},
 desparasita:{nivel:'consulta',titulo:'Desparasitación',causas:null,info:'Te indicamos el producto y la dosis según su peso, edad y estilo de vida.',tips:[]},
};

// ---------- Árbol ----------
const P={
 inicio:{t:['¡Hola! Soy Miko, el asistente de Veterinaria Los Andes.','Te ayudo a entender qué le pasa a tu mascota y qué tan urgente es. Te oriento, pero no reemplazo la evaluación de un veterinario.','¿Qué mascota tienes?'],
   o:[['Perro','menu',{esp:'perro'}],['Gato','menu',{esp:'gato'}],['Conejo','menu',{esp:'conejo'}],['Otro exótico (ave, hurón, roedor, reptil)','menu',{esp:'exotico'}],['Encontré un animal silvestre herido',R.silvestre,{esp:'silvestre'}]]},
 menu:{t:e=>['¿Qué le está pasando a tu '+nombreEsp(e)+'?'],
   o:[['Es una emergencia','urg'],['Vómitos o diarrea','gi1'],['No come o está decaído','dec1'],['Cojea, tiene una herida o un golpe','les1'],['Picazón, piel o pelo','piel1'],['Tos, estornudos o le cuesta respirar','resp1'],['Ojos u oídos','oo1'],['Problemas para orinar','uri1'],['Comió algo tóxico o raro','tox1'],['Vacunas, control o esterilización','prev1']]},
 urg:{t:['Marca lo que está pasando:'],
   o:[['Convulsiona o tiembla sin control',R.convulsion],['Lo atropellaron o se cayó de altura',R.trauma],['Le cuesta respirar o tiene encías moradas o pálidas',R.respira],['Sangra mucho y no para',R.sangrado],['Se desmayó o no responde',R.colapso],['Guata hinchada e intenta vomitar sin poder',R.torsion],['Jadea mucho, babea o se tambalea con calor',R.calor],['Parto: puja más de 1 hora y no nace la cría',R.parto],['Ninguna de estas','menu']]},
 // Digestivo
 gi1:{t:['¿Qué tiene?'],o:e=>e.esp==='conejo'?[['Diarrea o no hace fecas',R.conejo],['Vómitos (los conejos no vomitan)',R.conejo]]:[['Vómitos','gi2'],['Diarrea','gi2'],['Vómitos y diarrea','gi2']]},
 gi2:{t:['¿Ves alguna de estas señales?'],o:e=>{const o=[['Sangre en el vómito, o heces negras o con mucha sangre',R.sangreGI],['Está muy decaído o no se puede parar',R.decaidoGI]];
   if(e.esp==='perro')o.push(['Guata hinchada e intenta vomitar sin poder',R.torsion]);
   o.push([e.esp==='gato'?'Es gatito o no tiene vacunas al día':'Es cachorro o no tiene vacunas al día',R.cachorroGI],['Ninguna de estas','gi3']);return o}},
 gi3:{t:['¿Desde cuándo está así?'],o:[['Menos de 24 horas','gi4'],['Más de 24 horas',R.largoGI]]},
 gi4:{t:['¿Toma agua y la retiene?'],o:[['Sí, toma y no vomita el agua',R.leveGI],['No, vomita hasta el agua',R.aguaGI]]},
 // Decaído
 dec1:{t:['¿Cuánto tiempo lleva sin comer o decaído?'],o:e=>e.esp==='conejo'?[['Cualquier tiempo: es un conejo',R.conejo]]:[['Menos de un día','dec2'],['Uno a dos días',e.esp==='gato'?R.gatoSinComer:'dec2'],['Más de dos días',e.esp==='gato'?R.gatoSinComer:R.sinComer]]},
 dec2:{t:['¿Tiene alguno de estos síntomas?'],o:[['Fiebre, temblores o se queja al tocarlo',R.fiebre],['Vómitos o diarrea','gi2'],['Respira rápido o con esfuerzo',R.respira],['Solo está más tranquilo de lo normal',R.decaidoLeve]]},
 // Lesiones
 les1:{t:['¿Qué pasó?'],o:[['Cojea','les2'],['Tiene una herida','les3'],['Lo atropellaron, recibió un golpe fuerte o se cayó',R.trauma],['No puede mover las patas traseras',R.columna]]},
 les2:{t:['¿Apoya la pata?'],o:[['No la apoya nada, o está deformada o muy hinchada',R.fractura],['La apoya, pero cojea','les4']]},
 les4:{t:['¿Desde cuándo cojea?'],o:[['Menos de 2 días',R.cojera],['Hace más tiempo o le pasa seguido',R.cojeraLarga]]},
 les3:{t:['¿Cómo es la herida?'],o:[['Sangra mucho o es profunda',R.sangrado],['Es una mordedura de otro animal',R.mordedura],['Es pequeña o un rasguño',R.heridaChica]]},
 // Piel
 piel1:{t:['¿Qué notas en su piel?'],o:[['Se rasca o se muerde mucho',R.picazon],['Se le cae el pelo o tiene ronchas',R.pelo],['Tiene un bulto o una masa',R.bulto],['Tiene garrapatas',R.garrapatas],['Se le hinchó la cara o el hocico','piel2']]},
 piel2:{t:['¿Le cuesta respirar?'],o:[['Sí',R.hinchazon],['No, respira normal',R.alergia]]},
 // Respiratorio
 resp1:{t:['¿Qué notas?'],o:e=>{const o=[['Le cuesta respirar, respira con la boca abierta o tiene encías moradas',R.respira]];
   if(e.esp==='conejo')o.push(['Estornudos o mocos',R.conejoResp]);else{o.push(['Tos','resp2'],['Estornudos o mocos',R.estornudos])}return o}},
 resp2:{t:['¿Cómo es la tos?'],o:[['Seca, como si tuviera algo atorado',R.tos],['Tose y se cansa rápido, o es mayor',R.corazon]]},
 // Ojos y oídos
 oo1:{t:['¿Ojos u oídos?'],o:[['Ojos','ojo1'],['Oídos','oido1']]},
 ojo1:{t:['¿Cómo está el ojo?'],o:[['Está fuera de su lugar',R.ojoFuera],['Cerrado, muy rojo o recibió un golpe',R.ojoGrave],['Tiene lagañas o secreción',R.conjuntivitis],['Se ve opaco o azulado',R.ojoOpaco]]},
 oido1:{t:['¿Qué notas en sus oídos?'],o:[['Sacude la cabeza, se rasca o tienen mal olor',R.otitis],['La oreja está hinchada como un globo',R.otohematoma]]},
 // Urinario
 uri1:{t:['¿Qué notas al orinar?'],o:e=>[['Hace fuerza y no sale orina, o salen solo gotas',R.obstruccion],['Orina con sangre o muy seguido',e.esp==='gato'?R.urinarioGato:R.urinario],['Toma mucha agua y orina mucho',R.bebeMucho],['Hembra sin esterilizar, con secreción y decaída',R.piometra]]},
 // Tóxicos
 tox1:{t:['¿Qué comió?'],o:[['Chocolate, uvas o pasas, chicles o dulces sin azúcar',R.toxico],['Medicamentos de personas',R.toxico],['Veneno para ratas o caracoles',R.toxico],['Cebolla o ajo en cantidad',R.toxico],['Lirios (en gatos) o anticongelante',R.toxico],['Un objeto: juguete, hueso, calcetín…','tox2'],['Una planta o algo que no conozco',R.planta]]},
 tox2:{t:['¿Vomita, no come o no puede hacer caca?'],o:[['Sí',R.objetoGrave],['No, por ahora está normal',R.objeto]]},
 // Prevención
 prev1:{t:['¿Qué necesitas?'],o:[['Vacunas',R.vacunas],['Control sano',R.control],['Esterilización',R.esteriliza],['Desparasitación',R.desparasita]]},
};
const nombreEsp=e=>({perro:'perro',gato:'gato',conejo:'conejo',exotico:'mascota'})[e.esp]||'mascota';
const ESP_FORM={perro:'Perro',gato:'Gato',conejo:'Otro',exotico:'Otro'};

// ---------- Interfaz ----------
const $=id=>document.getElementById(id);
const panel=$('chat'),log=$('chatLog'),ops=$('chatOps');
let est={esp:null},ruta=[],ocupado=false;
const pausa=ms=>new Promise(r=>setTimeout(r,window.MIKO_RAPIDO?0:ms));
function burbuja(html,quien){const d=document.createElement('div');d.className='msg '+quien;d.dataset.hora=new Date().toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit',hour12:false});d.innerHTML=html;log.appendChild(d);log.scrollTop=log.scrollHeight;return d}
async function miko(textos){for(const t of textos){const esc=burbuja('<span class="esc"><i></i><i></i><i></i></span>','bot');await pausa(Math.min(350+t.length*8,1100));esc.innerHTML=t;log.scrollTop=log.scrollHeight}}
function limpiarOps(){ops.innerHTML=''}
function boton(txt,fn,cls){const b=document.createElement('button');b.type='button';b.className='op'+(cls?' '+cls:'');b.innerHTML=txt;b.onclick=fn;ops.appendChild(b);return b}
function enlace(txt,href,cls,nueva){const a=document.createElement('a');a.className='op '+(cls||'');a.href=href;a.innerHTML=txt;if(nueva){a.target='_blank';a.rel='noopener'}ops.appendChild(a);return a}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);

async function ir(id){const n=P[id];limpiarOps();
  await miko(typeof n.t==='function'?n.t(est):n.t);
  const lista=typeof n.o==='function'?n.o(est):n.o;
  lista.forEach(([txt,sig,extra])=>boton(esc(txt),async()=>{if(ocupado)return;ocupado=true;
    burbuja(esc(txt),'yo');if(extra)Object.assign(est,extra);
    if(id!=='inicio')ruta.push(txt);
    if(sig==='menu')ruta=[];
    if(typeof sig==='string')await ir(sig);else await resultado(sig);ocupado=false}));
  if(id!=='inicio')boton('Volver al inicio',reiniciar,'sec');
}
function resumen(){return 'Mascota: '+({exotico:'exótico',silvestre:'animal silvestre'}[est.esp]||est.esp)+(ruta.length?' · '+ruta.join(' › '):'')}
async function resultado(r){limpiarOps();const desde=log.children.length;
  const cab={urg:'<b class="nivel urg">URGENCIA</b>',hoy:'<b class="nivel hoy">Atención hoy</b>',consulta:'<b class="nivel consulta">Agenda una consulta</b>'}[r.nivel];
  const msgs=[cab+' '+esc(r.titulo)];
  if(r.nivel==='urg')msgs.push('Llama <b>ahora</b> al <a href="'+TEL+'">'+FONO+'</a> y ven de inmediato a O\'Higgins 178. En urgencias tenemos horario flexible.');
  if(r.causas)msgs.push('<b>Puede deberse a:</b> '+esc(r.causas));
  if(r.info)msgs.push(esc(r.info));
  if(r.tips&&r.tips.length)msgs.push('<b>Mientras tanto:</b><ul>'+r.tips.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>');
  if(est.esp==='exotico'&&r.causas)msgs.push('Las aves y los exóticos esconden sus síntomas: cuando se notan, suelen estar avanzados. Te recomendamos traerlo pronto.');
  if(r.nivel==='hoy')msgs.push('Debe verlo un veterinario <b>hoy</b>. Escríbenos o llámanos y te damos la hora más pronta.');
  if(r.nivel==='consulta'&&r.causas)msgs.push('Te recomiendo agendar una consulta para revisarlo. Si empeora, escríbenos.');
  if(r.nivel==='consulta'&&!r.causas)msgs.push('Puedes reservar tu hora aquí mismo.');
  await miko(msgs);
  const primero=log.children[desde];if(primero)setTimeout(()=>{log.scrollTop=primero.offsetTop-12},60);
  const texto='Hola, les escribo desde la página web de Veterinaria Los Andes. Miko me recomendó contactarlos. '+resumen()+'. Resultado: '+r.titulo+'.';
  const wsp='https://wa.me/'+WSP+'?text='+encodeURIComponent(texto);
  if(r.nivel==='urg'){enlace('Llamar ahora '+FONO,TEL,'urg');enlace('Avisar por WhatsApp',wsp,'owsp',true)}
  else if(r.nivel==='hoy'){enlace('Escribir por WhatsApp',wsp,'owsp',true);enlace('Llamar '+FONO,TEL,'');boton('Reservar consulta',()=>reservar(r),'')}
  else{boton('Reservar consulta',()=>reservar(r),'');enlace('Escribir por WhatsApp',wsp,'owsp',true)}
  boton('Consultar por otro síntoma',()=>{ruta=[];burbuja('Consultar por otro síntoma','yo');ir('menu')},'sec');
  boton('Volver al inicio',reiniciar,'sec');
}
function reservar(r){cerrar();const f=document.getElementById('fReserva');if(!f)return;
  const m=f.querySelector('[name=motivo]');if(m)m.value=('Miko: '+r.titulo+'. '+resumen()).slice(0,280);
  const s=f.querySelector('[name=especie]');if(s&&ESP_FORM[est.esp])s.value=ESP_FORM[est.esp];
  document.getElementById('reservas').scrollIntoView({behavior:'smooth'});
  setTimeout(()=>{const d=document.getElementById('rFecha');if(d)d.focus({preventScroll:true})},900)}
function reiniciar(){if(ocupado)return;est={esp:null};ruta=[];log.innerHTML='';ir('inicio')}
let iniciado=false;
function abrir(){panel.hidden=false;document.body.classList.add('chat-abierto');requestAnimationFrame(()=>panel.classList.add('ver'));
  if(!iniciado){iniciado=true;ir('inicio')}setTimeout(()=>{const b=ops.querySelector('.op');if(b)b.focus({preventScroll:true})},400)}
function cerrar(){panel.classList.remove('ver');document.body.classList.remove('chat-abierto');setTimeout(()=>panel.hidden=true,250)}
$('chatAbrir').onclick=abrir;$('chatCerrar').onclick=cerrar;$('chatReiniciar').onclick=reiniciar;
addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)cerrar()});
window.abrirMiko=abrir;
})();
