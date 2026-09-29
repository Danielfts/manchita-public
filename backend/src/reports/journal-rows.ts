import { MMD_FIELD_KEYS } from 'src/game/journal-value';
import { sentenceCase } from './report-format';

/** The parts of a chapter a report labels journal entries with. */
export interface ChapterInfo {
  id: string;
  index: number;
  story: number;
  title: string;
}

/** One answer from a journal, flattened for a spreadsheet row. */
export interface JournalFieldRow {
  chapterIndex: number;
  story: number | null;
  chapterTitle: string;
  key: string;
  label: string;
  text: string;
}

/**
 * Spanish headers for the journal keys the chapter graphs extract, in chapter
 * order (the order is what columns and rows are sorted by).
 *
 * Keys the graphs no longer emit are kept, because journals written before a
 * schema change still carry them.
 */
const JOURNAL_FIELD_LABELS: Record<string, string> = {
  // Ch1
  nickname: 'Apodo',
  designSkills: 'Habilidades en diseño',
  motivation: 'Motivación',
  // Ch2
  modalityChoice: 'Modalidad elegida',
  choiceJustification: 'Justificación de la modalidad',
  doubtsAndStrengths: 'Dudas y fortalezas',
  // Ch3
  setback: 'Contingencia',
  adaptationStrategy: 'Estrategia de adaptación',
  // Ch4
  keyConcepts: 'Conceptos clave',
  conceptConnections: 'Conexiones entre conceptos',
  conceptMap: 'Mapa conceptual (código Mermaid)',
  // Ch5
  strategicAlly: 'Aliado estratégico',
  allyJustification: 'Justificación del aliado',
  ethicalConsiderations: 'Consideraciones éticas',
  // Ch6
  swampIdentification: 'Identificación del pantano',
  swampStrategy: 'Estrategia para el pantano',
  // Ch7
  chosenRoute: 'Ruta escogida (pregunta, hipótesis o premisa)',
  thesisRoute: 'Ruta del trabajo de grado',
  budgetIncreaseStrategy: 'Estrategia ante aumento de presupuesto',
  budgetReductionStrategy: 'Estrategia ante reducción de presupuesto',
  // Ch8
  chosenCharacter: 'Personaje escogido',
  projectAdjustments: 'Ajustes al trabajo de grado',
  thesisChanges: 'Cambios en el trabajo de grado',
  // Ch9
  methodology: 'Metodología escogida',
  chosenMethodology: 'Metodología escogida',
  scenarioResponses: 'Respuestas a situaciones hipotéticas',
  hypotheticalResponses: 'Respuestas a situaciones hipotéticas',
  // Ch10
  guardianQuestionsAndAnswers: 'Preguntas de los guardianes y respuestas',
  questionsAndAnswers: 'Preguntas y respuestas',
  // ── Story 2 (Thesina) ──
  // Ch11
  explorerName: 'Nombre de explorador',
  projectPurpose: 'Propósito del proyecto',
  personalStrengths: 'Fortalezas personales',
  explorerRole: 'Rol de explorador',
  entryEmotion: 'Emoción al entrar a Thesina',
  // Ch12
  selectedKeywords: 'Palabras clave seleccionadas',
  tentativeTopic: 'Tema tentativo',
  personalConnection: 'Conexión personal y pertinencia',
  visualCommunicationRationale:
    'Justificación como problema de comunicación visual',
  // Ch13
  identifiedSituation: 'Situación identificada',
  problemEvidence: 'Evidencia del problema',
  problemStatement: 'Enunciado de la problemática',
  problemType: 'Tipo de problema',
  disciplinaryCheck: 'Verificación disciplinar',
  // Ch14
  generalObjective: 'Objetivo general',
  specificObjectives: 'Objetivos específicos',
  objectivesObservation: 'Observación sobre los objetivos',
  // Ch15
  challengeAnswers: 'Respuestas a las preguntas reto',
  threeIdeas: 'Tres ideas o enfoques',
  favoriteIdea: 'Idea elegida',
  manchitaOpinion: 'Opinión de Manchita sobre la idea',
  // Ch16
  fieldActivities: 'Actividades de campo',
  preliminarySchedule: 'Cronograma preliminar',
  keyNeeds: 'Necesidades clave',
  earlyRisks: 'Riesgos o alertas tempranas',
  // Ch17
  timeAndResources: 'Tiempo y recursos reales',
  scopeAdjustment: 'Ajuste de alcance',
  refinedStatement: 'Tema y problemática refinados',
  // Ch18
  fragmentClassification: 'Clasificación de fragmentos',
  apaExample: 'Ejemplo de cita y referencia APA',
  validatedSources: 'Fuentes validadas',
  sourceReflection: 'Reflexión sobre fuentes y plagio',
  // Ch19
  academicMilestones: 'Hitos académicos',
  globalSchedule: 'Cronograma global',
  riskWeek: 'Semana crítica',
  contingencyPlan: 'Plan ante imprevistos',
  scheduleCoherence: 'Coherencia del cronograma',
  // Ch20
  projectTitle: 'Título tentativo del proyecto',
  consolidatedDocument: 'Propuesta consolidada',
  selfReview: 'Autoevaluación de la propuesta',
  finalReflection: 'Reflexión final del recorrido',
};

const FIELD_ORDER = new Map(
  Object.keys(JOURNAL_FIELD_LABELS).map((key, index) => [key, index]),
);

/** Keys extracted as Mermaid markup. Shared with the graph extractor. */
const DIAGRAM_FIELD_KEYS = MMD_FIELD_KEYS;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** "someFieldKey" → "Some field key", for keys with no known label. */
function humanizeKey(key: string): string {
  return sentenceCase(
    key
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .toLowerCase(),
  );
}

export function journalFieldLabel(key: string): string {
  return JOURNAL_FIELD_LABELS[key] ?? humanizeKey(key);
}

/** Sort rank of a field within its chapter; unknown keys go last. */
export function journalFieldRank(key: string): number {
  return FIELD_ORDER.get(key) ?? Number.MAX_SAFE_INTEGER;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => `• ${formatValue(item)}`).join('\n');
  }
  if (isPlainObject(value)) {
    return Object.entries(value)
      .map(([key, item]) => `${humanizeKey(key)}: ${formatValue(item)}`)
      .join('\n');
  }
  return '';
}

/** Unwraps a ```mermaid fenced block the LLM sometimes emits. */
function stripCodeFence(code: string): string {
  const fenced = code.match(
    /^```(?:mermaid|mmd)?[ \t]*\r?\n([\s\S]*?)\r?\n?```$/i,
  );
  return (fenced ? fenced[1] : code).trim();
}

/**
 * Plain text of one stored journal value.
 *
 * Understands both storage generations: the current `{ kind, value, editable }`
 * envelope and the bare values written before it.
 */
export function journalValueText(key: string, raw: unknown): string {
  const isEnvelope = isPlainObject(raw) && 'kind' in raw;
  const value = isEnvelope ? raw.value : raw;
  const text = formatValue(value).trim();
  const isDiagram =
    DIAGRAM_FIELD_KEYS.has(key) || (isEnvelope && raw.kind === 'mmd');
  return isDiagram ? stripCodeFence(text) : text;
}

/**
 * Flattens a game's `journal` column into one row per non-empty answer,
 * sorted by chapter and then by the chapter's own field order.
 *
 * Journal keys are chapter indexes (1–10 for story 1, 11–20 for story 2), so
 * titles and stories come from the chapter table rather than a fixed map.
 */
export function readJournal(
  journal: unknown,
  chaptersByIndex: Map<number, ChapterInfo>,
): JournalFieldRow[] {
  if (!isPlainObject(journal)) return [];

  const rows: JournalFieldRow[] = [];
  for (const [chapterKey, chapterData] of Object.entries(journal)) {
    const chapterIndex = Number(chapterKey);
    if (!Number.isFinite(chapterIndex) || !isPlainObject(chapterData)) continue;
    const chapter = chaptersByIndex.get(chapterIndex);

    for (const [key, raw] of Object.entries(chapterData)) {
      const text = journalValueText(key, raw);
      if (!text) continue;
      rows.push({
        chapterIndex,
        story: chapter?.story ?? null,
        chapterTitle: chapter
          ? sentenceCase(chapter.title)
          : `Capítulo ${chapterIndex}`,
        key,
        label: journalFieldLabel(key),
        text,
      });
    }
  }

  return rows.sort(
    (a, b) =>
      a.chapterIndex - b.chapterIndex ||
      journalFieldRank(a.key) - journalFieldRank(b.key) ||
      a.key.localeCompare(b.key),
  );
}
