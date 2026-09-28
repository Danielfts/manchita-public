import { TitleCasePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { filter, firstValueFrom } from 'rxjs';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import mermaid from 'mermaid';
import { AuthService } from '../../../services/auth.service';
import { GameService } from '../../../services/game.service';
import { JournalEntryValue } from '../../../domain/game-save.dto';
import { reportKey, ReportService } from '../../../services/report.service';

/** The identifying fields the journal header is filled in from. */
interface JournalStudent {
  givenName: string;
  lastName: string;
  ldapUsername: string;
  semester: number | string;
  program: string;
}

interface ChapterJournalEntry {
  chapter: number;
  chapterTitle: string;
  fields: {
    label: string;
    value: JournalEntryValue;
    renderKey: string;
  }[];
}

@Component({
  selector: 'app-journal-detail',
  standalone: true,
  imports: [RouterLink, ReactiveFormsModule, TitleCasePipe],
  templateUrl: './journal-detail.component.html',
  styleUrl: './journal-detail.component.scss',
})
export class JournalDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly gameService = inject(GameService);
  private readonly sanitizer = inject(DomSanitizer);
  readonly reportService = inject(ReportService);
  readonly reportKey = reportKey;

  gameId = '';
  storyId = '';
  profile = this.authService.profile;
  journalEntries: ChapterJournalEntry[] = [];
  /** Rendered SVG per `renderKey`, for the fields that drew successfully. */
  mermaidSvgs: Record<string, SafeHtml> = {};
  /**
   * `renderKey`s whose diagram could not be drawn. The template falls back to
   * showing the raw markup for these, instead of spinning on "Renderizando…"
   * forever.
   */
  mermaidErrors: Record<string, boolean> = {};
  /** Keeps Mermaid's DOM ids unique across renders within the page's lifetime. */
  private renderNonce = 0;

  /**
   * True when an admin is reading someone else's journal, which the route
   * declares via `data.adminView`. It swaps the data source for the
   * rank-checked admin endpoint and drops the "open the game" shortcut, since
   * an admin cannot play another student's game.
   */
  adminView = false;
  /** Where the back button goes; depends on how the page was reached. */
  backLink = '/journal';
  /** "Name (username)" of the journal's owner, shown only in admin view. */
  ownerLabel = signal<string | undefined>(undefined);
  gameLabel = signal<string | undefined>(undefined);
  loading = signal(true);
  loadError = signal<string | undefined>(undefined);

  /**
   * Journal keys the backend extracts as Mermaid markup (see
   * `journal-extractor.ts`). Journals written before the value envelope was
   * introduced store bare strings with no `kind`, so the key is what tells us
   * a diagram is a diagram for that older data.
   */
  private readonly MERMAID_FIELD_KEYS = new Set(['conceptMap']);

  /**
   * Matches the line that opens a Mermaid document. Deliberately strict — prose
   * can easily start with a word like "graph", and misreading an answer as a
   * diagram is worse than leaving an unrecognised one as text, since the field
   * key already covers the diagram this app actually generates.
   */
  private readonly MERMAID_HEADER_RE =
    /^(?:(?:graph|flowchart)\s+(?:TB|TD|BT|RL|LR)\b|(?:sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|mindmap|timeline|quadrantChart|requirementDiagram|gitGraph|C4Context|kanban|(?:sankey|xychart|block|packet|architecture|radar|treemap)-beta)\s*[:;]?\s*$)/;

  private readonly FIELD_LABELS: Record<string, string> = {
    // Ch1
    nickname: 'Apodo',
    designSkills: 'Habilidades en diseño',
    motivation: 'Motivación',
    // Ch2
    modalityChoice: 'Modalidad elegida',
    choiceJustification: 'Justificación',
    doubtsAndStrengths: 'Dudas y fortalezas',
    // Ch3
    setback: 'Contingencia',
    adaptationStrategy: 'Estrategia de adaptación',
    // Ch4
    keyConcepts: 'Conceptos clave',
    conceptConnections: 'Conexiones entre conceptos',
    conceptMap: 'Gráfico de conceptos (Mermaid)',
    // Ch5
    strategicAlly: 'Aliado estratégico',
    allyJustification: 'Justificación de la elección',
    ethicalConsiderations: 'Consideraciones éticas',
    // Ch6
    swampIdentification: 'Identificación del pantano',
    swampStrategy: 'Estrategia para el pantano',
    // Ch7
    thesisRoute: 'Ruta del trabajo de grado',
    budgetIncreaseStrategy: 'Estrategia ante aumento de presupuesto',
    budgetReductionStrategy: 'Estrategia ante reducción de presupuesto',
    // Ch8
    chosenCharacter: 'Personaje escogido',
    thesisChanges: 'Cambios en el trabajo de grado',
    // Ch9
    chosenMethodology: 'Metodología escogida',
    hypotheticalResponses: 'Respuestas a situaciones hipotéticas',
    // Ch10
    questionsAndAnswers: 'Preguntas y respuestas',
    guardianQuestionsAndAnswers: 'Preguntas de los guardianes y respuestas',
    // ── Historia 2 (Thesina) ──
    // Keep in step with JOURNAL_FIELD_LABELS in
    // backend/src/reports/journal-rows.ts, which labels the same keys for Excel.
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

  /**
   * Chapter titles, keyed by the global chapter index (1-20), loaded from the
   * API rather than hardcoded.
   *
   * A per-story map cannot work here: journal keys are global indexes and a
   * single game's journal spans both stories, so there is no one story to key
   * by. The chapter table already has these titles, and the report builder
   * resolves them the same way.
   */
  private chapterTitles = new Map<number, string>();

  /**
   * Populate `chapterTitles` from the API, once per component instance.
   *
   * `getChapters()` is a cached BehaviorSubject shared across the app, so this
   * is a map build rather than a request in the common case. A failure is
   * non-fatal: entries fall back to "Capítulo N".
   */
  private async loadChapterTitles() {
    if (this.chapterTitles.size > 0) return;
    try {
      const chapters = await firstValueFrom(
        this.gameService.getChapters().pipe(filter((c) => c.length > 0)),
      );
      this.chapterTitles = new Map(chapters.map((c) => [c.index, c.title]));
    } catch {
      // Leave the map empty; the caller falls back to "Capítulo N".
    }
  }


  journalForm: FormGroup = this.fb.group({
    // Datos del estudiante
    studentName: [{ value: '', disabled: true }],
    studentCode: [{ value: '', disabled: true }],
    semesterSubject: [{ value: '', disabled: true }],
    explorerRole: [{ value: '', disabled: true }],
    startDate: [{ value: '', disabled: true }],

    // Propósito del viaje
    projectPurpose: [{ value: '', disabled: true }],

    // Mapa de ruta inicial
    selectedModality: [{ value: '', disabled: true }],
    tentativeTopic: [{ value: '', disabled: true }],
    keywords: [{ value: '', disabled: true }],
    personalStrengths: [{ value: '', disabled: true }],

    // Consolidación del horizonte temático
    thesisTopic: [{ value: '', disabled: true }],
    problemStatement: [{ value: '', disabled: true }],
    generalObjective: [{ value: '', disabled: true }],
    specificObjectives: [{ value: '', disabled: true }],
    teacherObservations: [{ value: '', disabled: true }],

    // Evaluación personal
    mostChallenging: [{ value: '', disabled: true }],
    discoveredStrengths: [{ value: '', disabled: true }],
    topicsToValidate: [{ value: '', disabled: true }],
  });

  ngOnInit() {
    this.gameId = this.route.snapshot.params['gameId'] ?? '';
    this.storyId = this.route.snapshot.queryParams['storyId'] ?? '1';
    this.adminView = this.route.snapshot.data['adminView'] === true;
    this.backLink = this.adminView ? '/user-admin/journals' : '/journal';

    if (this.adminView) {
      void this.loadOtherUserJournal();
    } else {
      this.populateStudentFields(this.profile());
      void this.loadOwnJournal();
    }
  }

  private populateStudentFields(user: JournalStudent | null | undefined) {
    if (!user) return;

    this.journalForm.patchValue({
      studentName: `${user.givenName} ${user.lastName}`,
      studentCode: user.ldapUsername,
      semesterSubject: `${user.semester} semestre — ${user.program}`,
    });
  }

  private async loadOwnJournal() {
    try {
      const response = await this.gameService.requestGames();
      const game = response.data.find((g) => g.id === this.gameId);
      this.gameLabel.set(game?.name ?? undefined);
      await this.buildJournalEntries(game?.journal);
    } catch (error) {
      console.error('Error al cargar la bitácora:', error);
      this.loadError.set('No se pudo cargar la bitácora.');
    } finally {
      this.loading.set(false);
    }
  }

  /**
   * Loads a journal that belongs to somebody else, through the rank-checked
   * admin endpoint. The student header is filled from the owner returned by
   * the API rather than from the signed-in profile.
   */
  private async loadOtherUserJournal() {
    try {
      const detail = await this.gameService.getUserJournal(this.gameId);
      this.populateStudentFields(detail.owner);
      this.ownerLabel.set(
        `${detail.owner.givenName} ${detail.owner.lastName} (${detail.owner.ldapUsername})`,
      );
      this.gameLabel.set(detail.gameName ?? undefined);
      await this.buildJournalEntries(detail.journal);
    } catch (error) {
      console.error('Error al cargar la bitácora:', error);
      this.loadError.set(
        'No se pudo cargar esta bitácora. Puede que ya no exista o que no tengas permiso para verla.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  private async buildJournalEntries(
    journal: Record<string, Record<string, JournalEntryValue>> | undefined,
  ) {
    if (!journal) return;

    await this.loadChapterTitles();

    this.journalEntries = Object.entries(journal)
      .map(([chapterIndex, data]) => {
        const idx = Number(chapterIndex);
        return {
          chapter: idx,
          chapterTitle: this.chapterTitles.get(idx) ?? `Capítulo ${idx}`,
          fields: Object.entries(data).map(([key, value], fieldIndex) => ({
            label: this.FIELD_LABELS[key] ?? key,
            value: this.normalizeJournalValue(key, value),
            renderKey: `${idx}-${fieldIndex}`,
          })),
        };
      })
      .sort((a, b) => a.chapter - b.chapter);

    await this.renderMermaidEntries();
  }

  /**
   * Turns a stored journal value into the `{ kind, value, editable }` shape the
   * template expects.
   *
   * Two storage generations have to be understood here: current entries are
   * written as that envelope, while entries written before it exist as bare
   * strings. For the older ones the envelope's `kind` is missing, so the field
   * key and the markup itself are what identify a diagram — without that, a
   * concept map from an older game renders as raw Mermaid source.
   */
  private normalizeJournalValue(
    key: string,
    rawValue: unknown,
  ): JournalEntryValue {
    const isEnvelope =
      typeof rawValue === 'object' && rawValue !== null && 'kind' in rawValue;

    const raw = isEnvelope
      ? (rawValue as Partial<JournalEntryValue>)
      : { kind: undefined, value: rawValue, editable: false };

    const value =
      raw.value !== null && raw.value !== undefined ? String(raw.value) : null;
    const kind: JournalEntryValue['kind'] =
      raw.kind === 'mmd' || this.isMermaidField(key, value) ? 'mmd' : 'text';

    return { kind, value, editable: raw.editable === true };
  }

  /** Whether an entry with no usable `kind` should still be drawn as a diagram. */
  private isMermaidField(key: string, value: string | null): boolean {
    if (!value?.trim()) return false;
    return (
      this.MERMAID_FIELD_KEYS.has(key) ||
      this.MERMAID_HEADER_RE.test(this.firstDiagramLine(value))
    );
  }

  /**
   * First meaningful line of a Mermaid document: the part that names the
   * diagram type, once a fenced code block, a YAML frontmatter block and any
   * `%%` directives/comments have been skipped.
   */
  private firstDiagramLine(code: string): string {
    const lines = this.stripCodeFence(code).split('\n');
    let i = 0;

    // Frontmatter, e.g. the `config: look: handDrawn` header the ch4 prompt asks for.
    while (i < lines.length && !lines[i].trim()) i++;
    if (lines[i]?.trim() === '---') {
      i++;
      while (i < lines.length && lines[i].trim() !== '---') i++;
      i++;
    }

    while (i < lines.length) {
      const line = lines[i].trim();
      if (line && !line.startsWith('%%')) return line;
      i++;
    }
    return '';
  }

  /**
   * Unwraps a ```mermaid fenced block. The markup is LLM-generated, so it
   * sometimes arrives fenced even though the schema asks for bare source, and
   * Mermaid cannot parse the fences.
   */
  private stripCodeFence(code: string): string {
    const fenced = code
      .trim()
      .match(/^```(?:mermaid|mmd)?[ \t]*\r?\n([\s\S]*?)\r?\n?```$/i);
    return (fenced ? fenced[1] : code).trim();
  }

  private async renderMermaidEntries() {
    this.mermaidSvgs = {};
    this.mermaidErrors = {};

    const mmdFields = this.journalEntries.flatMap((entry) =>
      entry.fields.filter(
        (field) => field.value.kind === 'mmd' && !!field.value.value?.trim(),
      ),
    );

    if (mmdFields.length === 0) return;

    mermaid.initialize({
      startOnLoad: false,
      theme: 'default',
      // Journal markup is derived from student-authored text, so labels are
      // sanitized and click bindings are refused rather than trusted.
      securityLevel: 'strict',
      // Without this, a diagram that fails to parse leaves Mermaid's own
      // "Syntax error" SVG orphaned in <body> instead of being cleaned up.
      suppressErrorRendering: true,
    });

    for (const field of mmdFields) {
      const renderId = `journal-graph-${field.renderKey.replace(/[^a-zA-Z0-9-]/g, '-')}-${this.renderNonce++}`;
      try {
        const { svg } = await mermaid.render(
          renderId,
          this.stripCodeFence(field.value.value!),
        );
        this.mermaidSvgs[field.renderKey] =
          this.sanitizer.bypassSecurityTrustHtml(svg);
      } catch (error) {
        console.error('Mermaid journal render error:', error);
        this.mermaidErrors[field.renderKey] = true;
      }
    }
  }
}
