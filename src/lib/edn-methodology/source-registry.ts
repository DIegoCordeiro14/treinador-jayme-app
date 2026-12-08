// src/lib/edn-methodology/source-registry.ts
// Registro de FONTES metodológicas e seu status de acesso (Bloco 01/02).
// Fontes que exigem autenticação NÃO foram contornadas; ficam registradas como
// inacessíveis e as regras dependentes delas permanecem 'pending_review'.

import type { MethodologySource } from './types';

export const SOURCES: Record<string, MethodologySource> = {
  edn_course_drive: {
    id: 'edn_course_drive', kind: 'course', title: 'Curso EDN — Google Drive (Jayme De Lamadrid)',
    url: 'https://drive.google.com/drive/folders/1FiQoW40kG8uDx6DkMsWwYX3pvrFog9Ga',
    accessStatus: 'accessible',
    notes: 'Acessado em 2026-12-08 pelo conector Google Drive autorizado pelo dono do projeto (sem contornar autenticação): PDFs do curso e 38 vídeos de execução, lidos para docs/exercise-motion/06-METHODOLOGY-VALIDATION.csv. Os vídeos ainda não foram transcritos; só o que está marcado verificado_na_fonte no doc 06 vale como regra da EDN.',
  },
  edn_youtube: {
    id: 'edn_youtube', kind: 'video_channel', title: 'Canal oficial @jaymedelamadrid',
    url: 'https://www.youtube.com/@jaymedelamadrid', accessStatus: 'not_scrapable',
    notes: 'Transcrições não extraídas de forma confiável nesta sessão. Regras derivadas daqui exigem revisão com timestamp.',
  },
  edn_instagram: {
    id: 'edn_instagram', kind: 'social', title: 'Instagram oficial @jaymedelamadrid',
    url: 'https://www.instagram.com/jaymedelamadrid/reels/', accessStatus: 'not_scrapable',
    notes: 'Conteúdo exige login/é dinâmico; não raspado.',
  },
  sci_hypertrophy: {
    id: 'sci_hypertrophy', kind: 'scientific', title: 'Literatura de hipertrofia/treino resistido (referência geral)',
    accessStatus: 'accessible',
    notes: 'Base para heurísticas conservadoras (faixas de reps, proximidade da falha, descanso) enquanto o material EDN não é validado. NÃO representa a metodologia EDN oficial.',
  },
};

export const INACCESSIBLE_SOURCES = Object.values(SOURCES).filter(s => s.accessStatus === 'auth_required' || s.accessStatus === 'not_scrapable');
