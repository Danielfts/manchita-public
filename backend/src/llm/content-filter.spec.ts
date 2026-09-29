import {
  contentFilterCategories,
  contentFilterInteraction,
  isContentFilterError,
} from './content-filter';

/**
 * The fixture is the real payload Azure returned for a chapter-20 self-review
 * whose wording it mis-scored; keeping it verbatim is the point of the test.
 */
const azureError = {
  status: 400,
  code: 'content_filter',
  param: 'prompt',
  error: {
    message: 'The response was filtered due to the prompt triggering...',
    param: 'prompt',
    code: 'content_filter',
    status: 400,
    innererror: {
      code: 'ResponsibleAIPolicyViolation',
      content_filter_result: {
        hate: { filtered: false, severity: 'safe' },
        jailbreak: { detected: false, filtered: false },
        self_harm: { filtered: true, severity: 'medium' },
        sexual: { filtered: false, severity: 'safe' },
        violence: { filtered: false, severity: 'safe' },
      },
    },
  },
};

describe('isContentFilterError', () => {
  it('recognises the real Azure rejection', () => {
    expect(isContentFilterError(azureError)).toBe(true);
  });

  it('recognises it by the top-level code alone', () => {
    expect(isContentFilterError({ code: 'content_filter' })).toBe(true);
  });

  it('recognises it by the inner policy code alone', () => {
    expect(
      isContentFilterError({
        error: { innererror: { code: 'ResponsibleAIPolicyViolation' } },
      }),
    ).toBe(true);
  });

  it('lets every other failure through untouched', () => {
    expect(isContentFilterError(new Error('boom'))).toBe(false);
    expect(isContentFilterError({ status: 429, code: 'rate_limit' })).toBe(
      false,
    );
    expect(isContentFilterError(null)).toBe(false);
    expect(isContentFilterError(undefined)).toBe(false);
    expect(isContentFilterError('content_filter')).toBe(false);
  });
});

describe('contentFilterCategories', () => {
  it('reports only the categories that actually tripped', () => {
    expect(contentFilterCategories(azureError)).toBe('self_harm:medium');
  });

  it('reports a detected-only category such as jailbreak', () => {
    expect(
      contentFilterCategories({
        error: {
          innererror: {
            content_filter_result: { jailbreak: { detected: true } },
          },
        },
      }),
    ).toBe('jailbreak:detected');
  });

  it('degrades instead of throwing when the payload is absent', () => {
    expect(contentFilterCategories(new Error('boom'))).toBe('unknown');
    expect(contentFilterCategories(null)).toBe('unknown');
  });
});

describe('contentFilterInteraction', () => {
  it('is a displayable ai interaction', () => {
    const interaction = contentFilterInteraction();
    expect(interaction.type).toBe('ai');
    expect(interaction.id).toBeTruthy();
    expect(interaction.content.trim().length).toBeGreaterThan(0);
  });

  it('never names the category it was flagged under', () => {
    const { content } = contentFilterInteraction();
    expect(content).not.toMatch(/self.?harm|autolesi|suicid|violen|sexual/i);
  });

  it('asks the student to rephrase, which is what actually recovers', () => {
    expect(contentFilterInteraction().content).toMatch(
      /otra vez|otras palabras/i,
    );
  });
});
