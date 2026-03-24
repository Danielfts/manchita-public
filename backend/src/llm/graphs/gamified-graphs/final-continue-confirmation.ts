import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { Command, interrupt } from '@langchain/langgraph';
import { AzureChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
import { RESPONSE_NODE } from '../tags';
import { StateType } from './graph-state';

export function createFinalContinueConfirmationNodes(
  llm: AzureChatOpenAI,
  chapterSystemMessage: SystemMessage,
) {
  const validateContinueIntent = async (message: string) => {
    const prompt = ChatPromptTemplate.fromTemplate(`
      Determina si el usuario expresa intención de continuar al siguiente capítulo.

      Mensaje del usuario: {message}

      Reglas:
      - Responde true si el usuario expresa claramente intención de continuar.
      - Responde true para afirmaciones breves neutrales como: "ok", "dale", "listo", "sí", "continuemos".
      - Responde false si el mensaje es negativo, ambiguo, irrelevante, confuso o no tiene sentido.
    `);
    const chain = prompt.pipe(
      llm.withStructuredOutput(
        z.object({
          shouldContinue: z.boolean(),
        }),
      ),
    );
    const response = await chain.invoke({ message });
    return response.shouldContinue;
  };

  const askReadyToContinue = async (state: StateType) => {
    const response = await llm.invoke(
      [
        chapterSystemMessage,
        ...state.messages,
        new SystemMessage(
          'Antes de seguir, pregúntale al usuario si está listo para continuar al siguiente capítulo.',
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const awaitContinueConfirmation = async (_state: StateType) => {
    const userMessage = interrupt(
      'Esperando confirmación del usuario para continuar',
    );
    const shouldContinue = await validateContinueIntent(userMessage);
    const humanMessage = new HumanMessage(userMessage);
    return new Command({
      goto: shouldContinue ? 'end_node' : 'reassureAndWait',
      update: { messages: [humanMessage] },
    });
  };

  const reassureAndWait = async (state: StateType) => {
    const response = await llm.invoke(
      [
        chapterSystemMessage,
        ...state.messages,
        new SystemMessage(
          'El usuario no está listo para continuar o su mensaje no fue claro. Responde con empatía (por ejemplo: "No te preocupes, esperaré a que estés listo") y vuelve a pedir confirmación para continuar.',
        ),
      ],
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  return {
    askReadyToContinue,
    awaitContinueConfirmation,
    reassureAndWait,
  };
}
