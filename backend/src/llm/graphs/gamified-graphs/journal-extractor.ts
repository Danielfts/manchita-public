import { AzureChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
import { StateType } from './graph-state';

/**
 * Creates a journal extractor node for a given chapter.
 *
 * The node reads the full conversation from state, calls the LLM with a
 * chapter-specific structured output schema, and writes the extracted fields
 * into `state.journalData` so the `end_node` can include them in the
 * `chapter_complete` event.
 *
 * @param llm - The shared AzureChatOpenAI instance
 * @param schema - Zod schema describing the journal fields for this chapter
 * @param chapterIndex - Chapter number (used in the extraction prompt)
 */
export function createJournalExtractorNode(
  llm: AzureChatOpenAI,
  schema: z.ZodObject<z.ZodRawShape>,
  chapterIndex: number,
) {
  const structuredLlm = llm.withStructuredOutput(schema);

  return async (state: StateType): Promise<Partial<StateType>> => {
    const conversationText = state.messages
      .map((m) => `${m.getType().toUpperCase()}: ${m.content}`)
      .join('\n');

    const schemaDescription = Object.entries(schema.shape)
      .map(([key, val]) => `- ${key}: ${val.description ?? ''}`)
      .join('\n');

    const prompt = `
Eres un asistente que extrae y resume información de conversaciones educativas.

A continuación, se muestra la conversación completa del capítulo ${chapterIndex} 
entre Manchita (asistente) y el estudiante (usuario).

Extrae los campos solicitados basándote exclusivamente en lo que el estudiante 
expresó. Sé fiel a sus palabras, conciso y en el mismo idioma que usó el estudiante.

Campos a extraer:
${schemaDescription}

CONVERSACIÓN:
${conversationText}
    `.trim();

    const result = await structuredLlm.invoke(prompt);
    const journalData = Object.entries(
      result as Record<string, unknown>,
    ).reduce(
      (acc, [key, value]) => {
        acc[key] = {
          kind: key === 'conceptMap' ? 'mmd' : 'text',
          value,
          editable: false,
        };
        return acc;
      },
      {} as Record<
        string,
        { kind: 'text' | 'mmd'; value: unknown; editable: boolean }
      >,
    );

    return { journalData };
  };
}
