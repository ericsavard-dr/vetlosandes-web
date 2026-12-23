// Reemplazo de vendor/supabase.js para las pruebas: habla con server.js.
const URL_FAKE = 'http://localhost:8799';
const llamar = (ruta, b) => fetch(URL_FAKE + ruta, { method: 'POST', body: JSON.stringify(b) }).then(r => r.json());
class Q {
  constructor(t) { this.b = { tabla: t, accion: 'select', filtros: [] }; }
  select() { if (this.b.accion === 'select') this.b.accion = 'select'; return this; }
  insert(d) { this.b.accion = 'insert'; this.b.datos = d; return this; }
  upsert(d) { this.b.accion = 'upsert'; this.b.datos = d; return this; }
  update(d) { this.b.accion = 'update'; this.b.datos = d; return this; }
  delete() { this.b.accion = 'delete'; return this; }
  eq(c, v) { this.b.filtros.push({ col: c, op: 'eq', val: v }); return this; }
  neq(c, v) { this.b.filtros.push({ col: c, op: 'neq', val: v }); return this; }
  gt(c, v) { this.b.filtros.push({ col: c, op: 'gt', val: v }); return this; }
  gte(c, v) { this.b.filtros.push({ col: c, op: 'gte', val: v }); return this; }
  lt(c, v) { this.b.filtros.push({ col: c, op: 'lt', val: v }); return this; }
  lte(c, v) { this.b.filtros.push({ col: c, op: 'lte', val: v }); return this; }
  in(c, v) { this.b.filtros.push({ col: c, op: 'in', val: v }); return this; }
  order(c) { this.b.orden = c; return this; }
  limit(n) { this.b.limite = n; return this; }
  single() { this.b.uno = true; return this; }
  maybeSingle() { this.b.uno = true; this.b.quizas = true; return this; }
  then(ok, mal) { return llamar('/q', this.b).then(ok, mal); }
}
export function createClient() {
  const usuario = JSON.parse(localStorage.getItem('fake-user') || '{"id":"u1","email":"e@x.cl"}');
  return {
    from: t => new Q(t),
    rpc: async (fn) => ({ data: fn === 'soy_vendedor' ? false : 'c1', error: null }),
    functions: { invoke: async (n, { body }) => llamar('/fn', body) },
    auth: {
      getSession: async () => ({ data: { session: navigator.onLine ? { user: usuario } : null } }),
      onAuthStateChange: () => {}, signOut: async () => {}
    }
  };
}
