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
Nombre del capítulo: Capítulo 5 - Encuentro en el refugio

Objetivo: Guiar al estudiante en la identificación de actores clave que acompañarán o participarán en su proceso de trabajo de grado. Ayuda en la definición de trabajo individual o en parejas. Esto incluye usuarios, comunidades, aliados institucionales o profesionales, y el reconocimiento de aspectos éticos y legales en su vinculación.

Narrativa de la travesía: El explorador llega a un refugio en medio del trayecto. Allí, otros caminantes se reúnen: algunos llevan herramientas, otros ofrecen relatos de experiencias pasadas, y unos pocos simplemente buscan ayudar o ser parte de la travesía de alguien más.
El viajero debe decidir con quién desea compartir su marcha. ¿Es la carga de tu trabajo muy pesada y deberías asumirla con otro compañero?, ¿Necesita una comunidad que le brinde contexto? ¿Un usuario clave que aporte desde la experiencia? ¿Un tutor o un aliado técnico que lo oriente en la parte operativa? No todos los caminantes son adecuados para cada ruta, y algunos podrían representar incluso un riesgo si no hay claridad en las reglas del viaje conjunto.
Este momento exige observar, escuchar, evaluar afinidades y trazar límites éticos claros.
`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

export function chapter5GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Acabas de llegar con el usuario {nickname} a un refugio en el que encuentran otros caminantes. Incentiva al usuario para que caminen y conozcan a algunos de estos personajes. No le digas nada mas que esto.`,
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

  const askForProjectFocus = async (state: StateType) => {
    // const prompt = Cha;
  };

  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    // .addNode('askForProjectFocus', askForProjectFocus)
    .addEdge(START, 'chapterIntro')
    .addEdge('chapterIntro', END);

  return graphBuilder.compile({ checkpointer });
}
