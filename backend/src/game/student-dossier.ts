/**
 * Cross-chapter carry-over for Manchita Explora (story 2).
 *
 * Explora's chapters are cumulative in a way Guía's are not: chapter 19 checks
 * its schedule against chapters 16 and 17, and chapter 20 consolidates
 * everything from 12 onward. Rather than have each graph re-ask what the
 * student already answered, every story-2 chapter receives a "dossier" — a
 * scoped, pre-rendered summary of the facts that specific chapter needs.
 *
 * The source is `game.journal`, not `game.persistentState`, for one decisive
 * reason: games that finished story 1 before Explora existed already have
 * journal entries for chapters 1-10, but their persistentState holds only
 * `{ userNickname }`. Reading the journal makes carry-over work retroactively.
 * `persistentState` is kept as a narrow override layer for the few facts a
 * graph writes back via `carryOverData`.
 *
 * Wiring is deliberately minimal: `GameService.prompt()` merges the result into
 * the object it already passes as `persistentState`, `LlmService` already
 * spreads that into the graph's initial state, and the three fields below are
 * declared on the shared `StateAnnotation`. No change to `LlmService` and no
 * change to the ten existing story-1 graphs.
 */

import { unwrapJournalValue } from './journal-value';

/** Identifiers for every fact a story-2 chapter can ask for. */
export type FactId =
  // Story 1 — Temadigra
  | 'apodo'
  | 'habilidades'
  | 'motivacion'
  | 'modalidad'
  | 'justificacionModalidad'
  | 'conceptosClave'
  | 'conexionesConceptos'
  | 'aliado'
  | 'consideracionesEticas'
  | 'estancamiento'
  | 'estrategiaEstancamiento'
  | 'rutaPremisa'
  | 'presupuestoMas'
  | 'presupuestoMenos'
  | 'metodologia'
  // Story 2 — Thesina
  | 'rolExplorador'
  | 'propositoProyecto'
  | 'fortalezas'
  | 'palabrasClave'
  | 'tema'
  | 'pertinenciaTema'
  | 'problema'
  | 'evidenciaProblema'
  | 'tipoProblema'
  | 'objetivoGeneral'
  | 'objetivosEspecificos'
  | 'ideasEnfoque'
  | 'ideaFavorita'
  | 'actividades'
  | 'cronogramaPreliminar'
  | 'necesidades'
  | 'riesgos'
  | 'tiempoRecursos'
  | 'ajusteViabilidad'
  | 'temaRefinado'
  | 'citaAPA'
  | 'fuentesValidadas'
  | 'cronogramaGlobal'
  | 'semanaCritica'
  | 'planContingencia';

interface FactSource {
  /** Chapter index whose journal entry holds this fact. */
  chapter: number;
  /** Journal field key within that entry. */
  key: string;
  /** Spanish label shown to Manchita. */
  label: string;
}

/**
 * Where each fact comes from.
 *
 * Story-1 keys were read off the live journal schemas in
 * `backend/src/llm/graphs/gamified-graphs/ch*-graph.ts`; story-2 keys must match
 * the schemas in ch11-ch20.
 */
export const FACT_SOURCES: Record<FactId, FactSource> = {
  // ── Story 1 (Temadigra) ────────────────────────────────────────────────
  apodo: { chapter: 1, key: 'nickname', label: 'Apodo' },
  habilidades: {
    chapter: 1,
    key: 'designSkills',
    label: 'Habilidades en diseño',
  },
  motivacion: { chapter: 1, key: 'motivation', label: 'Motivación' },
  modalidad: {
    chapter: 2,
    key: 'modalityChoice',
    label: 'Modalidad de trabajo de grado',
  },
  justificacionModalidad: {
    chapter: 2,
    key: 'choiceJustification',
    label: 'Justificación de la modalidad',
  },
  conceptosClave: {
    chapter: 4,
    key: 'keyConcepts',
    label: 'Conceptos clave del mapa',
  },
  conexionesConceptos: {
    chapter: 4,
    key: 'conceptConnections',
    label: 'Conexiones entre conceptos',
  },
  aliado: { chapter: 5, key: 'strategicAlly', label: 'Aliado estratégico' },
  consideracionesEticas: {
    chapter: 5,
    key: 'ethicalConsiderations',
    label: 'Consideraciones éticas',
  },
  estancamiento: {
    chapter: 6,
    key: 'swampIdentification',
    label: 'Estancamiento reconocido',
  },
  estrategiaEstancamiento: {
    chapter: 6,
    key: 'swampStrategy',
    label: 'Estrategia ante el estancamiento',
  },
  rutaPremisa: {
    chapter: 7,
    key: 'chosenRoute',
    label: 'Pregunta orientadora o premisa',
  },
  presupuestoMas: {
    chapter: 7,
    key: 'budgetIncreaseStrategy',
    label: 'Si el presupuesto sube',
  },
  presupuestoMenos: {
    chapter: 7,
    key: 'budgetReductionStrategy',
    label: 'Si el presupuesto baja',
  },
  metodologia: {
    chapter: 9,
    key: 'methodology',
    label: 'Metodología declarada',
  },
  // ── Story 2 (Thesina) ──────────────────────────────────────────────────
  rolExplorador: {
    chapter: 11,
    key: 'explorerRole',
    label: 'Rol de explorador',
  },
  propositoProyecto: {
    chapter: 11,
    key: 'projectPurpose',
    label: 'Propósito del proyecto',
  },
  fortalezas: {
    chapter: 11,
    key: 'personalStrengths',
    label: 'Fortalezas',
  },
  palabrasClave: {
    chapter: 12,
    key: 'selectedKeywords',
    label: 'Palabras clave',
  },
  tema: { chapter: 12, key: 'tentativeTopic', label: 'Tema tentativo' },
  pertinenciaTema: {
    chapter: 12,
    key: 'personalConnection',
    label: 'Pertinencia del tema',
  },
  problema: { chapter: 13, key: 'problemStatement', label: 'Problemática' },
  evidenciaProblema: {
    chapter: 13,
    key: 'problemEvidence',
    label: 'Evidencia del problema',
  },
  tipoProblema: {
    chapter: 13,
    key: 'problemType',
    label: 'Tipo de problema',
  },
  objetivoGeneral: {
    chapter: 14,
    key: 'generalObjective',
    label: 'Objetivo general',
  },
  objetivosEspecificos: {
    chapter: 14,
    key: 'specificObjectives',
    label: 'Objetivos específicos',
  },
  ideasEnfoque: { chapter: 15, key: 'threeIdeas', label: 'Ideas de enfoque' },
  ideaFavorita: { chapter: 15, key: 'favoriteIdea', label: 'Idea elegida' },
  actividades: {
    chapter: 16,
    key: 'fieldActivities',
    label: 'Actividades de campo',
  },
  cronogramaPreliminar: {
    chapter: 16,
    key: 'preliminarySchedule',
    label: 'Cronograma preliminar',
  },
  necesidades: {
    chapter: 16,
    key: 'keyNeeds',
    label: 'Necesidades y apoyos',
  },
  riesgos: { chapter: 16, key: 'earlyRisks', label: 'Riesgos tempranos' },
  tiempoRecursos: {
    chapter: 17,
    key: 'timeAndResources',
    label: 'Tiempo y recursos reales',
  },
  ajusteViabilidad: {
    chapter: 17,
    key: 'scopeAdjustment',
    label: 'Ajuste de alcance',
  },
  temaRefinado: {
    chapter: 17,
    key: 'refinedStatement',
    label: 'Tema y problemática refinados',
  },
  citaAPA: { chapter: 18, key: 'apaExample', label: 'Cita y referencia APA' },
  fuentesValidadas: {
    chapter: 18,
    key: 'validatedSources',
    label: 'Fuentes validadas',
  },
  cronogramaGlobal: {
    chapter: 19,
    key: 'globalSchedule',
    label: 'Cronograma global',
  },
  semanaCritica: { chapter: 19, key: 'riskWeek', label: 'Semana crítica' },
  planContingencia: {
    chapter: 19,
    key: 'contingencyPlan',
    label: 'Plan ante imprevistos',
  },
};

/**
 * Facts that a graph may write back through `carryOverData`, which then take
 * precedence over the journal. Keys are `game.persistentState` field names.
 */
const PERSISTENT_OVERRIDES: Partial<Record<FactId, string>> = {
  apodo: 'userNickname',
  rolExplorador: 'explorerRole',
};

/**
 * Which facts each story-2 chapter receives.
 *
 * Ordered most to least important: when the dossier exceeds its character
 * budget, facts are dropped from the tail.
 */
export const DOSSIER_DEPENDENCIES: Record<number, readonly FactId[]> = {
  11: ['apodo', 'habilidades', 'motivacion'],
  12: [
    'rolExplorador',
    'apodo',
    'conceptosClave',
    'conexionesConceptos',
    'rutaPremisa',
    'modalidad',
    'propositoProyecto',
  ],
  13: [
    'rolExplorador',
    'tema',
    'palabrasClave',
    'pertinenciaTema',
    'rutaPremisa',
    'conceptosClave',
  ],
  14: [
    'rolExplorador',
    'problema',
    'tipoProblema',
    'tema',
    'evidenciaProblema',
  ],
  15: [
    'rolExplorador',
    'problema',
    'objetivoGeneral',
    'objetivosEspecificos',
    'tema',
    'habilidades',
  ],
  16: [
    'rolExplorador',
    'objetivoGeneral',
    'objetivosEspecificos',
    'ideaFavorita',
    'metodologia',
    'aliado',
    'consideracionesEticas',
    'problema',
  ],
  17: [
    'rolExplorador',
    'problema',
    'objetivoGeneral',
    'objetivosEspecificos',
    'actividades',
    'cronogramaPreliminar',
    'necesidades',
    'riesgos',
    'estancamiento',
    'estrategiaEstancamiento',
    'presupuestoMas',
    'presupuestoMenos',
    'tema',
  ],
  18: ['rolExplorador', 'tema', 'problema', 'conceptosClave', 'metodologia'],
  19: [
    'rolExplorador',
    'actividades',
    'cronogramaPreliminar',
    'necesidades',
    'riesgos',
    'tiempoRecursos',
    'ajusteViabilidad',
    'temaRefinado',
    'objetivosEspecificos',
    'modalidad',
  ],
  20: [
    'rolExplorador',
    'apodo',
    'temaRefinado',
    'tema',
    'problema',
    'tipoProblema',
    'objetivoGeneral',
    'objetivosEspecificos',
    'ideaFavorita',
    'actividades',
    'necesidades',
    'cronogramaGlobal',
    'semanaCritica',
    'planContingencia',
    'citaAPA',
    'fuentesValidadas',
    'metodologia',
    'ajusteViabilidad',
  ],
};

/**
 * Facts whose absence changes how a chapter behaves. Reported in `dossierGaps`
 * so a node can ask the student instead of proceeding on an assumption.
 */
export const REQUIRED_FACTS: Record<number, readonly FactId[]> = {
  13: ['tema'],
  14: ['problema'],
  15: ['problema', 'objetivoGeneral'],
  16: ['objetivoGeneral', 'ideaFavorita'],
  17: ['problema', 'objetivoGeneral', 'actividades'],
  19: ['cronogramaPreliminar'],
  20: ['problema', 'objetivoGeneral'],
};

/** Longest a single fact may be before it is truncated. */
export const MAX_FACT_CHARS = 500;
/** Longest the whole rendered dossier may be. */
export const MAX_DOSSIER_CHARS = 6000;

export interface StudentDossier {
  /** Rendered Spanish summary, ready to drop into a prompt. */
  studentDossier: string;
  /** The same facts as a flat map, for validators that need one value. */
  dossierFacts: Record<string, string>;
  /** Ids of required facts that are missing. */
  dossierGaps: string[];
}

const EMPTY: StudentDossier = {
  studentDossier: '',
  dossierFacts: {},
  dossierGaps: [],
};

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * Read one fact out of the journal, preferring a persistentState override.
 * Returns an empty string when the fact has not been recorded.
 */
function readFact(
  factId: FactId,
  journal: Record<string, unknown>,
  persistentState: Record<string, unknown>,
): string {
  const overrideKey = PERSISTENT_OVERRIDES[factId];
  if (overrideKey) {
    const override = persistentState?.[overrideKey];
    if (typeof override === 'string' && override.trim().length > 0) {
      return truncate(override.trim(), MAX_FACT_CHARS);
    }
  }

  const source = FACT_SOURCES[factId];
  const entry = journal?.[String(source.chapter)];
  if (typeof entry !== 'object' || entry === null) return '';

  const raw = (entry as Record<string, unknown>)[source.key];
  // Mermaid fields are excluded on purpose: `conceptMap` is by far the largest
  // journal field and says nothing that `keyConcepts` and `conceptConnections`
  // do not already say at a tenth of the tokens.
  if (raw !== null && typeof raw === 'object' && 'kind' in raw) {
    if ((raw as { kind?: unknown }).kind === 'mmd') return '';
  }

  const text = unwrapJournalValue(raw).trim();
  return text.length === 0 ? '' : truncate(text, MAX_FACT_CHARS);
}

/**
 * Build the carry-over dossier for one story-2 chapter.
 *
 * @param journal - `game.journal`, keyed by chapter index as a string
 * @param persistentState - `game.persistentState`
 * @param chapterIndex - the chapter about to run
 * @returns fields to spread into the graph's initial state; all-empty for
 *          story-1 chapters, which do not use a dossier
 */
export function buildStudentDossier(
  journal: Record<string, unknown> | null | undefined,
  persistentState: Record<string, unknown> | null | undefined,
  chapterIndex: number,
): StudentDossier {
  const dependencies = DOSSIER_DEPENDENCIES[chapterIndex];
  if (!dependencies) return { ...EMPTY };

  const safeJournal = journal ?? {};
  const safeState = persistentState ?? {};

  const dossierFacts: Record<string, string> = {};
  const present: { factId: FactId; label: string; value: string }[] = [];

  for (const factId of dependencies) {
    const value = readFact(factId, safeJournal, safeState);
    if (value.length === 0) continue;
    dossierFacts[factId] = value;
    present.push({ factId, label: FACT_SOURCES[factId].label, value });
  }

  const required = REQUIRED_FACTS[chapterIndex] ?? [];
  const dossierGaps = required.filter((factId) => !dossierFacts[factId]);

  return {
    studentDossier: render(present, chapterIndex),
    dossierFacts,
    dossierGaps,
  };
}

/**
 * Render the facts as Spanish prose, split into the two territories so
 * Manchita Explora can refer to each the way the narrative does.
 */
function render(
  present: { factId: FactId; label: string; value: string }[],
  chapterIndex: number,
): string {
  if (present.length === 0) {
    return [
      'REGISTRO DEL ESTUDIANTE',
      'Todavía no hay registros previos en la bitácora de este estudiante.',
      'No asumas nada sobre su proyecto: pregúntale directamente lo que necesites.',
    ].join('\n');
  }

  const lines: string[] = [
    'REGISTRO DEL ESTUDIANTE (extraído de su bitácora)',
    '',
  ];

  const temadigra = present.filter((f) => FACT_SOURCES[f.factId].chapter <= 10);
  const thesina = present.filter((f) => FACT_SOURCES[f.factId].chapter >= 11);

  if (temadigra.length > 0) {
    lines.push('### Antecedentes de Temadigra (Manchita Guía)');
    for (const f of temadigra) lines.push(`- ${f.label}: ${f.value}`);
    lines.push('');
  }
  if (thesina.length > 0) {
    lines.push('### Avances en Thesina (Manchita Explora)');
    for (const f of thesina) lines.push(`- ${f.label}: ${f.value}`);
    lines.push('');
  }

  lines.push(
    'Usa estos datos para no repetirle preguntas que ya respondió y para dar continuidad a su proceso.',
    'Si algo que necesitas no aparece aquí, pregúntaselo: nunca lo inventes.',
  );

  const rendered = lines.join('\n');
  if (rendered.length <= MAX_DOSSIER_CHARS) return rendered;

  // Over budget: drop the least important facts (the tail of the dependency
  // list) and re-render, rather than truncating mid-sentence.
  return render(
    present.slice(0, Math.max(1, present.length - 1)),
    chapterIndex,
  );
}
