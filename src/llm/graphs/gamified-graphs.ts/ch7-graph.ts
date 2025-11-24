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
import { stateGraphFactory } from '../custom-agents';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 7: Elección del Rumbo: Rutas y Premisas

Nota: Visualizar el tiempo como un recurso finito que se agota. Considerar recursos económicos.

Objetivo: Guiar al estudiante en la formulación clara de su pregunta orientadora, hipótesis o premisa de diseño, a través de una toma de decisión estratégica entre diversas rutas posibles, considerando coherencia, viabilidad y afinidad con el propósito del proyecto.

Narrativa de Travesía: En la travesía, el explorador alcanza una meseta elevada desde donde se abren múltiples senderos. En ese punto, un comerciante viajero, cubierto con un sombrero ancho y un morral lleno de mapas desgastados por el tiempo, aparece en el camino.
El comerciante despliega sobre una manta cuatro rutas distintas, cada una con su propio diseño, pendientes, valles y potenciales tesoros conceptuales. Estas representan diferentes formas de abordar el tema y la problemática: unas se basan en la exploración visual, otras en estudios con usuarios, algunas cruzan por métodos más analíticos.
`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

export function chapter6GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Introduce el usuario {nickname} a la meseta : 

        # Guion

        {nickname}, siento que cada vez es más dificil moverme. ¿Sientes lo mismo? Tal vez no estamos avanzando en tu proyecto de grado al ritmo que deberíamos. ¡Todo se siente muy espeso! Espera... ¡Ya se donde estamos! ¡Es el terrible pantano de la inacción!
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
