import { Component, inject, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../../services/auth.service';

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

  gameId = '';
  storyId = '';
  profile = this.authService.profile;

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

    // Registro de avance
    progressDate: [{ value: '', disabled: true }],
    chapterActivity: [{ value: '', disabled: true }],
    workSummary: [{ value: '', disabled: true }],
    mofidsAndBadges: [{ value: '', disabled: true }],
    briefReflection: [{ value: '', disabled: true }],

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
}
