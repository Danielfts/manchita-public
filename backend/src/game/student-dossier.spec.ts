import {
  buildStudentDossier,
  DOSSIER_DEPENDENCIES,
  FACT_SOURCES,
  MAX_DOSSIER_CHARS,
  MAX_FACT_CHARS,
  REQUIRED_FACTS,
} from './student-dossier';

/** Wrap a value the way journal-extractor stores it. */
const env = (value: unknown, kind: 'text' | 'mmd' = 'text') => ({
  kind,
  value,
  editable: false,
});

const story1Journal = {
  '1': {
    nickname: env('Tigre'),
    designSkills: env(['ilustración', 'tipografía']),
    motivation: env('Quiero visibilizar oficios tradicionales'),
  },
  '2': {
    modalityChoice: env('Investigación-creación'),
    choiceJustification: env('Me interesa producir una pieza'),
  },
  '4': {
    keyConcepts: env(['artesanía', 'memoria', 'territorio']),
    conceptConnections: env('La memoria conecta artesanía y territorio'),
    conceptMap: env('graph TD; A-->B;', 'mmd'),
  },
  '9': { methodology: env('Diseño centrado en el usuario') },
};

describe('buildStudentDossier', () => {
  it('returns empty fields for story-1 chapters', () => {
    const result = buildStudentDossier(story1Journal, {}, 4);
    expect(result.studentDossier).toBe('');
    expect(result.dossierFacts).toEqual({});
    expect(result.dossierGaps).toEqual([]);
  });

  it('carries story-1 facts into chapter 11', () => {
    const { studentDossier, dossierFacts } = buildStudentDossier(
      story1Journal,
      {},
      11,
    );
    expect(dossierFacts.apodo).toBe('Tigre');
    expect(dossierFacts.habilidades).toBe('ilustración; tipografía');
    expect(studentDossier).toContain('Antecedentes de Temadigra');
    expect(studentDossier).toContain('Tigre');
  });

  it('excludes mermaid fields so the concept map does not blow the budget', () => {
    const { studentDossier, dossierFacts } = buildStudentDossier(
      story1Journal,
      {},
      12,
    );
    expect(dossierFacts.conceptosClave).toContain('artesanía');
    expect(studentDossier).not.toContain('graph TD');
  });

  it('prefers a persistentState override over the journal', () => {
    const { dossierFacts } = buildStudentDossier(
      story1Journal,
      { userNickname: 'Zorro' },
      11,
    );
    expect(dossierFacts.apodo).toBe('Zorro');
  });

  it('ignores a blank override and falls back to the journal', () => {
    const { dossierFacts } = buildStudentDossier(
      story1Journal,
      { userNickname: '   ' },
      11,
    );
    expect(dossierFacts.apodo).toBe('Tigre');
  });

  it('reads legacy bare values written before envelopes existed', () => {
    const legacy = { '1': { nickname: 'Tigre', designSkills: 'ilustración' } };
    const { dossierFacts } = buildStudentDossier(legacy, {}, 11);
    expect(dossierFacts.apodo).toBe('Tigre');
    expect(dossierFacts.habilidades).toBe('ilustración');
  });

  it('degrades to a no-records notice on an empty journal', () => {
    const { studentDossier, dossierFacts } = buildStudentDossier({}, {}, 11);
    expect(dossierFacts).toEqual({});
    expect(studentDossier).toContain('Todavía no hay registros previos');
    expect(studentDossier).toContain('pregúntale');
  });

  it('tolerates null journal and persistentState', () => {
    expect(() => buildStudentDossier(null, null, 13)).not.toThrow();
    expect(buildStudentDossier(null, null, 13).dossierGaps).toEqual(['tema']);
  });

  it('reports missing required facts as gaps', () => {
    const { dossierGaps } = buildStudentDossier(story1Journal, {}, 14);
    expect(dossierGaps).toEqual(['problema']);
  });

  it('reports no gaps once the required fact is recorded', () => {
    const journal = {
      ...story1Journal,
      '13': {
        problemStatement: env('Los oficios no se documentan visualmente'),
      },
    };
    expect(buildStudentDossier(journal, {}, 14).dossierGaps).toEqual([]);
  });

  it('truncates an over-long fact on a word boundary', () => {
    const journal = {
      '13': { problemStatement: env('palabra '.repeat(200).trim()) },
    };
    const { dossierFacts } = buildStudentDossier(journal, {}, 14);
    expect(dossierFacts.problema.length).toBeLessThanOrEqual(
      MAX_FACT_CHARS + 1,
    );
    expect(dossierFacts.problema.endsWith('…')).toBe(true);
  });

  it('keeps the rendered dossier inside its character budget', () => {
    // Chapter 20 depends on the most facts, so fill every one of them.
    const journal: Record<string, Record<string, unknown>> = {};
    for (const factId of DOSSIER_DEPENDENCIES[20]) {
      const source = FACT_SOURCES[factId];
      journal[String(source.chapter)] ??= {};
      journal[String(source.chapter)][source.key] = env('x'.repeat(600));
    }
    const { studentDossier } = buildStudentDossier(journal, {}, 20);
    expect(studentDossier.length).toBeLessThanOrEqual(MAX_DOSSIER_CHARS);
  });

  it('separates Temadigra and Thesina sections', () => {
    // Chapter 17 draws on story-1 chapters 6 and 7 (stagnation and budget),
    // so those have to be present for the Temadigra section to appear.
    const journal = {
      ...story1Journal,
      '6': {
        swampIdentification: env('Dejé en pausa las entrevistas'),
        swampStrategy: env('Atravesar el pantano con un plan semanal'),
      },
      '13': { problemStatement: env('Un problema concreto') },
      '14': { generalObjective: env('Diseñar un sistema visual') },
      '16': {
        fieldActivities: env('Entrevistas'),
        preliminarySchedule: env('Seis semanas'),
      },
    };
    const { studentDossier } = buildStudentDossier(journal, {}, 17);
    expect(studentDossier).toContain('Antecedentes de Temadigra');
    expect(studentDossier).toContain('Avances en Thesina');
  });

  it('declares a source for every fact every chapter depends on', () => {
    for (const [chapter, facts] of Object.entries(DOSSIER_DEPENDENCIES)) {
      for (const factId of facts) {
        expect(FACT_SOURCES[factId]).toBeDefined();
        // A chapter must never depend on a fact it produces itself or later.
        expect(FACT_SOURCES[factId].chapter).toBeLessThan(Number(chapter));
      }
    }
  });

  it('only requires facts the chapter also depends on', () => {
    for (const [chapter, facts] of Object.entries(REQUIRED_FACTS)) {
      for (const factId of facts) {
        expect(DOSSIER_DEPENDENCIES[Number(chapter)]).toContain(factId);
      }
    }
  });
});
