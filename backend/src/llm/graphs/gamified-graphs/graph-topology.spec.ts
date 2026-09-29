import { chapter11GraphFactory } from './ch11-graph';
import { chapter12GraphFactory } from './ch12-graph';
import { chapter13GraphFactory } from './ch13-graph';
import { chapter14GraphFactory } from './ch14-graph';
import { chapter15GraphFactory } from './ch15-graph';
import { chapter16GraphFactory } from './ch16-graph';
import { chapter17GraphFactory } from './ch17-graph';
import { chapter18GraphFactory } from './ch18-graph';
import { chapter19GraphFactory } from './ch19-graph';
import { chapter20GraphFactory } from './ch20-graph';

/**
 * Structural checks for the gamified chapter graphs.
 *
 * `compile()` validates the topology — every edge target declared, every
 * `ends:` target reachable — without touching the LLM, the vector store or the
 * checkpointer, so stubs suffice. Without this, a mis-wired graph only shows up
 * as a crash at Nest bootstrap, since every factory runs in the LlmService
 * constructor.
 */
/**
 * Minimal LLM stand-in. Factories call `withStructuredOutput` while building
 * their nodes, so the stub has to answer that much; nothing is ever invoked
 * because compile() does not run the nodes.
 */
const llmStub = {
  withStructuredOutput: () => ({ invoke: async () => ({}) }),
  invoke: async () => ({}),
  pipe: () => ({ invoke: async () => ({}) }),
} as never;
const stub = undefined as never;

/** Factories under test, keyed by the chapter index they are registered at. */
const FACTORIES: Record<number, (a: never, b: never, c: never) => unknown> = {
  11: chapter11GraphFactory,
  12: chapter12GraphFactory,
  13: chapter13GraphFactory,
  14: chapter14GraphFactory,
  15: chapter15GraphFactory,
  16: chapter16GraphFactory,
  17: chapter17GraphFactory,
  18: chapter18GraphFactory,
  19: chapter19GraphFactory,
  20: chapter20GraphFactory,
};

/** Node names the shared chapter tail depends on; they cannot be renamed. */
const REQUIRED_NODES = [
  'extractJournalEntry',
  'askReadyToContinue',
  'awaitContinueConfirmation',
  'reassureAndWait',
  'end_node',
];

describe('gamified chapter graphs', () => {
  for (const [index, factory] of Object.entries(FACTORIES)) {
    describe(`chapter ${index}`, () => {
      it('compiles with a valid topology', () => {
        expect(() => factory(llmStub, stub, stub)).not.toThrow();
      });

      it('wires the shared chapter tail', async () => {
        const graph = factory(llmStub, stub, stub) as {
          getGraphAsync: () => Promise<{ drawMermaid: () => string }>;
        };
        const mermaid = (await graph.getGraphAsync()).drawMermaid();
        for (const node of REQUIRED_NODES) {
          expect(mermaid).toContain(node);
        }
      });
    });
  }
});
