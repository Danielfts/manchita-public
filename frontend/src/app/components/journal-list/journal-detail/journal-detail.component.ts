import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import mermaid from 'mermaid';
import { AuthService } from '../../../services/auth.service';
import { GameService } from '../../../services/game.service';
import { JournalEntryValue } from '../../../domain/game-save.dto';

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
  imports: [RouterLink, ReactiveFormsModule],
  templateUrl: './journal-detail.component.html',
  styleUrl: './journal-detail.component.scss',
})
export class JournalDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly gameService = inject(GameService);
  private readonly sanitizer = inject(DomSanitizer);

  gameId = '';
  storyId = '';
  profile = this.authService.profile;
  journalEntries: ChapterJournalEntry[] = [];
  mermaidSvgs: Record<string, SafeHtml> = {};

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
  };

  private readonly CHAPTER_TITLES: Record<number, Record<number, string>> = {
    1: {
      1: 'Inicio de la Aventura',
      2: 'Cruce de Senderos',
      3: 'Clima Cambiante',
      4: 'Mirador de Mapeo',
      5: 'Encuentro en el Refugio',
      6: 'El Pantano de la Incción',
      7: 'Elección de Rumbo',
      8: 'El Poblado de las Decisiones',
      9: 'Ensayo de Travesía',
      10: 'Paso Fronterizo',
    },
    2: {
      1: 'Ingreso a Thesina',
      2: 'Cañón de Signos',
      3: 'Páramo de los Perdidos',
      4: 'Bosque de Rumbo',
      5: 'Reto Relámpago',
      6: 'Refugio de Campo',
      7: 'Punto de Quiebre',
      8: 'Templo de Apanac',
      9: 'Sala del Tiempo',
      10: 'Bitácora del Explorador',
    },
  };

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

    const storyIdInt = parseInt(this.storyId);
    const storyTitles =
      this.CHAPTER_TITLES[storyIdInt] ?? this.CHAPTER_TITLES[1];

    this.journalEntries = Object.entries(journal)
      .map(([chapterIndex, data]) => {
        const idx = Number(chapterIndex);
        return {
          chapter: idx,
          chapterTitle: storyTitles[idx] ?? `Capítulo ${idx}`,
          fields: Object.entries(data).map(([key, value], fieldIndex) => ({
            label: this.FIELD_LABELS[key] ?? key,
            value: this.normalizeJournalValue(value),
            renderKey: `${idx}-${fieldIndex}`,
          })),
        };
      })
      .sort((a, b) => a.chapter - b.chapter);

    await this.renderMermaidEntries();
  }

  private normalizeJournalValue(rawValue: unknown): JournalEntryValue {
    const isEnvelope =
      typeof rawValue === 'object' &&
      rawValue !== null &&
      'kind' in rawValue &&
      'value' in rawValue &&
      'editable' in rawValue;

    if (!isEnvelope) {
      return {
        kind: 'text',
        value:
          rawValue !== null && rawValue !== undefined ? String(rawValue) : null,
        editable: false,
      };
    }

    const raw = rawValue as JournalEntryValue;
    const kind = raw.kind === 'mmd' ? 'mmd' : 'text';
    const value =
      raw.value !== null && raw.value !== undefined ? String(raw.value) : null;
    const editable = raw.editable === true;
    return { kind, value, editable };
  }

  private async renderMermaidEntries() {
    this.mermaidSvgs = {};

    const mmdFields = this.journalEntries.flatMap((entry) =>
      entry.fields.filter(
        (field) => field.value.kind === 'mmd' && !!field.value.value,
      ),
    );

    if (mmdFields.length === 0) return;

    mermaid.initialize({
      startOnLoad: false,
      theme: 'default',
      securityLevel: 'loose',
    });

    for (const field of mmdFields) {
      try {
        const renderId = `journal-graph-${field.renderKey}-${Date.now()}`;
        const { svg } = await mermaid.render(renderId, field.value.value!);
        this.mermaidSvgs[field.renderKey] =
          this.sanitizer.bypassSecurityTrustHtml(svg);
      } catch (error) {
        console.error('Mermaid journal render error:', error);
      }
    }
  }
}
