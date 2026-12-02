// scripts/methodology-audit/integration/_lib.ts
// Utilitários dos testes de integração da auditoria (frente: perfil/segurança/integração/orquestração/Coach IA).
// Sem banco e sem rede: os motores reais são importados; o Supabase é substituído por um fake em memória.
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface Finding { id: string; scenario: string; check: string; observed: unknown; expected: string; coordinated: boolean }
const findings: Finding[] = [];

export function record(f: Finding): void {
  findings.push(f);
  const tag = f.coordinated ? 'COORDENADO' : 'NÃO-COORDENADO';
  console.log(`[${tag}] ${f.id} · ${f.check}`);
  console.log(`   observado: ${typeof f.observed === 'string' ? f.observed : JSON.stringify(f.observed)}`);
  console.log(`   esperado : ${f.expected}`);
}

export function summary(scenario: string): void {
  const mine = findings.filter((f) => f.scenario === scenario);
  const bad = mine.filter((f) => !f.coordinated).length;
  console.log(`\n== ${scenario}: ${mine.length} verificações · ${mine.length - bad} coordenadas · ${bad} não coordenadas ==`);
}

// ── Fake Supabase em memória (só o necessário para workout-actions) ─────────
type Row = Record<string, any>;
export type DB = Record<string, Row[]>;

export function fakeSupabase(db: DB) {
  const log: { table: string; op: string; payload?: any; filters: any[] }[] = [];
  function builder(table: string) {
    const st: { op: string; payload?: any; filters: [string, string, any][]; single: boolean; limit?: number } = { op: 'select', filters: [], single: false };
    const rows = () => (db[table] ??= []);
    const match = (r: Row) => st.filters.every(([op, col, val]) => {
      if (col.includes('.')) return true; // filtros em tabelas relacionadas: ignorados no fake
      if (op === 'eq') return r[col] === val;
      if (op === 'in') return (val as any[]).includes(r[col]);
      if (op === 'is') return (r[col] ?? null) === val;
      if (op === 'gte') return r[col] >= val;
      return true;
    });
    const withJoins = (r: Row): Row => {
      if (table === 'workout_days') return { ...r, workout_plans: (db.workout_plans ?? []).find((p) => p.id === r.plan_id) ?? null };
      return { ...r };
    };
    const exec = () => {
      log.push({ table, op: st.op, payload: st.payload, filters: st.filters });
      if (st.op === 'insert') {
        const arr = Array.isArray(st.payload) ? st.payload : [st.payload];
        const ins = arr.map((x: Row) => ({ id: x.id ?? `${table}-${rows().length + 1}`, ...x }));
        rows().push(...ins);
        return { data: st.single ? ins[0] : ins, error: null };
      }
      if (st.op === 'update') {
        const hit = rows().filter(match);
        hit.forEach((r) => Object.assign(r, st.payload));
        return { data: st.single ? hit[0] ?? null : hit, error: null };
      }
      if (st.op === 'delete') {
        const keep = rows().filter((r) => !match(r));
        const n = rows().length - keep.length; db[table] = keep;
        return { data: null, error: null, count: n };
      }
      let out = rows().filter(match).map(withJoins);
      if (st.limit != null) out = out.slice(0, st.limit);
      return { data: st.single ? out[0] ?? null : out, error: null };
    };
    const b: any = {
      select: () => b, order: () => b,
      eq: (c: string, v: any) => { st.filters.push(['eq', c, v]); return b; },
      in: (c: string, v: any) => { st.filters.push(['in', c, v]); return b; },
      is: (c: string, v: any) => { st.filters.push(['is', c, v]); return b; },
      gte: (c: string, v: any) => { st.filters.push(['gte', c, v]); return b; },
      not: () => b,
      limit: (n: number) => { st.limit = n; return b; },
      maybeSingle: () => { st.single = true; return b; },
      single: () => { st.single = true; return b; },
      insert: (p: any) => { st.op = 'insert'; st.payload = p; return b; },
      update: (p: any) => { st.op = 'update'; st.payload = p; return b; },
      delete: () => { st.op = 'delete'; return b; },
      upsert: (p: any) => { st.op = 'insert'; st.payload = p; return b; },
      then: (res: any, rej: any) => { try { return Promise.resolve(exec()).then(res, rej); } catch (e) { return Promise.reject(e).then(res, rej); } },
    };
    return b;
  }
  return { client: { from: (t: string) => builder(t) } as any, log, db };
}

/** Lê um arquivo do repositório (para checar o que uma TELA/ROTA realmente faz). */
export function readRepoFile(relFile: string): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs') as typeof import('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path') as typeof import('path');
  return fs.readFileSync(path.resolve(__dirname, '..', '..', '..', relFile), 'utf8');
}
