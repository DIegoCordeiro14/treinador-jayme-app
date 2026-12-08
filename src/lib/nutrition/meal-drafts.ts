// Rascunhos offline de refeição (NV3 · tela 25): a análise precisa de internet; a foto/texto fica guardada no aparelho
// e é processada quando a conexão voltar (ação do atleta ou automática). Nunca entra em food_logs sem confirmação.
const KEY = 'edn_meal_drafts_v1';
export const DRAFTS_EVENT = 'edn-meal-drafts-changed';

export interface MealDraft { id: string; createdAt: number; meal: string; photo?: { b64: string; type: string } | null; text?: string | null; label: string }

function read(): MealDraft[] { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
function write(list: MealDraft[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(DRAFTS_EVENT, { detail: list.length })); }
  catch { /* localStorage cheio (fotos grandes): descarta a foto e guarda só o texto */
    try { localStorage.setItem(KEY, JSON.stringify(list.map((d) => ({ ...d, photo: null, label: `${d.label} (foto não coube no armazenamento)` })))); } catch { /* ignore */ }
  }
}

export function listDrafts(): MealDraft[] { return read(); }
export function saveDraft(d: Omit<MealDraft, 'id' | 'createdAt'>): MealDraft {
  const draft: MealDraft = { ...d, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now() };
  write([...read(), draft].slice(-5)); // no máximo 5 rascunhos com foto por aparelho
  return draft;
}
export function removeDraft(id: string) { write(read().filter((d) => d.id !== id)); }
export function isOnline(): boolean { return typeof navigator === 'undefined' ? true : navigator.onLine !== false; }
