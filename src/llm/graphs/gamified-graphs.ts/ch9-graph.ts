import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import {
  AIMessage,
  AIMessageChunk,
  BaseMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import {
  Command,
  END,
  interrupt,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import { providerStrategy, toolStrategy, createAgent } from 'langchain';
import z from 'zod';
import { RESPONSE_NODE } from '../tags';
import { StateAnnotation, StateType } from './graph-state';
import { SystemMessagePrompt } from './system-prompt';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 9: Ensayo De Travesía

Nota: Visualizar el tiempo como un recurso finito que se agota. Considerar recursos económicos.

Objetivo: Permitir que el estudiante ponga a prueba su enfoque metodológico en un escenario simulado, enfrentando obstáculos hipotéticos que podrían surgir en la ejecución real. El propósito es fortalecer la claridad, aplicabilidad y flexibilidad de su estrategia de trabajo.
Narrativa de Viaje: Antes de cruzar la frontera del nuevo territorio, el explorador entra en una zona de entrenamiento de alta montaña, un terreno controlado donde podrá probar sus herramientas, brújula, provisiones y estrategias.
Esta etapa es un ensayo general, donde se recrean condiciones similares a las que enfrentará en su trabajo de grado real. Allí, se encontrará con personajes que simulan usuarios, asesores, obstáculos técnicos y dilemas éticos. El objetivo no es ejecutar el proyecto, sino verificar si está bien planteado y si sus herramientas son funcionales.
`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

export function chapter9GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Manchita le describe al usuario {nickname} la zona de entrenamiento en 
        la alta montaña. Describe la escena de forma imaginativa.
        Manchita le advierte al usuario que lo va a retar presentándole
        dificultades hipotéticas para fortalecer el planteamiento de su proyecto
        de grado.
        `,
      ],
    ]);
    const chain = prompt.pipe(llm);
    const response = await chain.invoke(
      {
        nickname: state.userNickname || state.username,
      },
      { tags: [RESPONSE_NODE] },
    );
    return { messages: [response] };
  };

  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', END);

  return graphBuilder.compile({ checkpointer });
}
