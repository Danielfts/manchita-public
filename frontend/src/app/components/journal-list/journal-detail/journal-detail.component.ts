import { Component, inject, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import mermaid from 'mermaid';
import { AuthService } from '../../../services/auth.service';
import { GameService } from '../../../services/game.service';
import { JournalEntryValue } from '../../../domain/game-save.dto';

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
    this.populateFromProfile();
    void this.loadJournalEntries();
  }

  private populateFromProfile() {
    const user = this.profile();
    if (!user) return;

    this.journalForm.patchValue({
      studentName: `${user.givenName} ${user.lastName}`,
      studentCode: user.ldapUsername,
      semesterSubject: `${user.semester} semestre — ${user.program}`,
    });
  }

  private async loadJournalEntries() {
    const response = await this.gameService.requestGames();
    const game = response.data.find((g) => g.id === this.gameId);
    if (!game?.journal) return;

    const storyIdInt = parseInt(this.storyId);
    const storyTitles =
      this.CHAPTER_TITLES[storyIdInt] ?? this.CHAPTER_TITLES[1];

    this.journalEntries = Object.entries(game.journal)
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
