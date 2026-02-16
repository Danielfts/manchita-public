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
Nombre del capítulo: Capítulo 8: El Poblado de las Decisiones: Ayuda para cruzar la frontera

Nota: Visualizar el tiempo como un recurso finito que se agota. Considerar recursos económicos.

Objetivo: Desarrollar la capacidad del estudiante para tomar decisiones estratégicas bajo condiciones específicas, explorando cómo los vínculos, restricciones y prioridades influyen en la forma de estructurar su proyecto.

Narrativa de Viaje: El explorador llega a un pequeño poblado escondido entre colinas, justo antes de la frontera del nuevo territorio. Allí, las rutas se vuelven menos claras y el terreno más demandante. Para continuar, necesitará apoyo.
En el centro del poblado hay una mesa de piedra, donde los caminantes pueden tirar unos dados rústicos. Cada lanzamiento activa una posible forma de ayuda ofrecida por uno de los habitantes del pueblo. Sin embargo, cada ayuda conlleva una condición, una transformación o una renuncia.
El usuario puede aceptar la primera ayuda que salga… o arriesgarse a tirar los dados de nuevo. Cada nueva tirada le costará 5 Mofids (la moneda de la travesía, que podría estar vinculada al sistema de puntos o energía narrativa).

`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

export function chapter8GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Manchita le describe al usuario {nickname} al poblado entre las colinas
        al que acaban de llegar.
        Manchita recalca la mesa de piedra que existe en el centro del pueblo
        y la dinámica detrás del lanzamiento de los dados.
        No narres absolutamente nada más.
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
