import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { JournalDetailComponent } from './journal-detail.component';
import { AuthService } from '../../../services/auth.service';
import { GameService } from '../../../services/game.service';

/**
 * The component's data source is exercised through `buildJournalEntries`, which
 * is where a stored journal value is classified as prose or as a diagram. These
 * tests use the real Mermaid renderer, so they cover the same path the page does.
 */
describe('JournalDetailComponent', () => {
  let fixture: ComponentFixture<JournalDetailComponent>;
  let component: JournalDetailComponent;

  const LEGACY_GRAPH = 'graph TD;\n  A[Maus] --> B[Testimonio oral];';
  const CURRENT_GRAPH =
    '---\nconfig:\n  look: handDrawn\n  theme: neutral\n---\n\nflowchart TD\n    A[Sostenibilidad] -->|usa| B[Arte]';

  /** Calls the private journal builder with a raw `journal` JSONB payload. */
  const build = (journal: Record<string, Record<string, unknown>>) =>
    (
      component as unknown as {
        buildJournalEntries: (j: unknown) => Promise<void>;
      }
    ).buildJournalEntries(journal);

  const fieldFor = (chapter: number, label: string) =>
    component.journalEntries
      .find((entry) => entry.chapter === chapter)!
      .fields.find((field) => field.label === label)!;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [JournalDetailComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: {}, queryParams: {}, data: {} } },
        },
        { provide: AuthService, useValue: { profile: () => null } },
        { provide: GameService, useValue: {} },
      ],
    }).compileComponents();

    // Created without `detectChanges()` so `ngOnInit` never fires and no HTTP
    // call is attempted; the journal is fed in directly by each test.
    fixture = TestBed.createComponent(JournalDetailComponent);
    component = fixture.componentInstance;
  });

  it('renders a diagram stored in the current envelope format', async () => {
    await build({
      4: { conceptMap: { kind: 'mmd', value: CURRENT_GRAPH, editable: false } },
    });

    const field = fieldFor(4, 'Gráfico de conceptos (Mermaid)');
    expect(field.value.kind).toBe('mmd');
    expect(component.mermaidSvgs[field.renderKey]).toBeTruthy();
    expect(component.mermaidErrors[field.renderKey]).toBeFalsy();
  });

  it('renders a legacy diagram stored as a bare string', async () => {
    await build({ 4: { conceptMap: LEGACY_GRAPH } });

    const field = fieldFor(4, 'Gráfico de conceptos (Mermaid)');
    expect(field.value.kind).toBe('mmd');
    expect(component.mermaidSvgs[field.renderKey]).toBeTruthy();
  });

  it('detects diagram markup under an unknown field key', async () => {
    await build({ 4: { someOtherMap: LEGACY_GRAPH } });

    const field = fieldFor(4, 'someOtherMap');
    expect(field.value.kind).toBe('mmd');
    expect(component.mermaidSvgs[field.renderKey]).toBeTruthy();
  });

  it('renders markup wrapped in a mermaid code fence', async () => {
    await build({
      4: {
        conceptMap: {
          kind: 'mmd',
          value: '```mermaid\n' + LEGACY_GRAPH + '\n```',
          editable: false,
        },
      },
    });

    const field = fieldFor(4, 'Gráfico de conceptos (Mermaid)');
    expect(component.mermaidSvgs[field.renderKey]).toBeTruthy();
  });

  it('falls back to the raw markup when a diagram cannot be drawn', async () => {
    await build({
      4: {
        conceptMap: {
          kind: 'mmd',
          value: 'graph TD;\n  A[[[unclosed --> ;;',
          editable: false,
        },
      },
    });

    const field = fieldFor(4, 'Gráfico de conceptos (Mermaid)');
    expect(component.mermaidSvgs[field.renderKey]).toBeUndefined();
    expect(component.mermaidErrors[field.renderKey]).toBeTrue();
    // A failed parse must not leave Mermaid's own error diagram behind.
    expect(document.querySelectorAll('[id^="journal-graph-"]').length).toBe(0);
  });

  it('keeps prose as text, including prose that merely mentions a graph', async () => {
    await build({
      1: { nickname: 'dani' },
      4: { conceptConnections: 'graph theory relates the concepts I picked' },
    });

    expect(fieldFor(1, 'Apodo').value).toEqual({
      kind: 'text',
      value: 'dani',
      editable: false,
    });
    expect(fieldFor(4, 'Conexiones entre conceptos').value.kind).toBe('text');
  });
});
