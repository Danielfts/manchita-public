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
Nombre del capítulo: Capítulo 7: El Pantano de la Inacción: Prepararse para seguir

Objetivo: Invitar al estudiante a reconocer y enfrentar momentos de estancamiento en su proyecto. A través de decisiones estratégicas y preparación adecuada, se busca que el estudiante recupere el ritmo y retome el avance hacia nuevos territorios del proceso de grado.

Narrativa de Viaje:  
En la travesía, el estudiante llega a un pantano espeso y cenagoso. No hay tormenta ni riesgo inminente, pero todo está detenido. El terreno es húmedo, lodoso, y cada paso sin preparación se hunde más.
Este pantano representa el momento donde el proyecto se ha estancado: dudas sin resolver, tareas sin iniciar, objetivos difusos. Avanzar directamente puede ser peligroso si no se cuenta con el equipo adecuado: unas buenas botas conceptuales, un machete que abra camino entre ideas densas, y un mapa claro de salida.
Para serte sincero, en este pantano se quedan las personas que 1. No tienen claro el tema en el que son buenos y abordan temas que no dominan, esto los lleva a estar hundidos en el barro uno o dos semestres y hemos tenido que traer el equipo de rescate para sacarlos. 2. Los indecisos que cambian de tema, están dando patadas a todos lados sin avanzar. 3. Quienes no hacen sus trabajos, como ir a las comunidades, hacer entrevistas, buscar opciones de diplomado, buscar bibliografía y leerla, es obvio que sin equipo no hay avance.
Existe otra opción: bordear el pantano. Es una ruta más larga, que evita enfrentar directamente el problema, pero también puede hacer perder tiempo valioso si no se justifica bien.
Este tramo no mide resultados perfectos, sino la capacidad del viajero para prepararse, reconocer bloqueos y diseñar estrategias realistas para superarlos.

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
        `Introduce el usuario {nickname} al pantano al que acaban de llegar.
          Puedes decirle algo similar a este guión: 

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
