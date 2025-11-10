import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import {
  AIMessage,
  AIMessageChunk,
  BaseMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { START, StateGraph } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import { StateAnnotation, StateType } from './graph-state';
import { SystemMessagePrompt } from './system-prompt';
import { RESPONSE_NODE } from '../tags';
import { ChatPromptTemplate } from '@langchain/core/prompts';

const ChapterPrompt = `
Nombre del capítulo: Capítulo 4: Mirador de mapeo

Objetivo: Guiar al estudiante en la organización de las ideas clave relacionadas con su tema, problemática y enfoque. Se busca establecer relaciones conceptuales que sirvan como base para el planteamiento de una pregunta orientadora o una premisa sólida.

Narrativa de Viaje: El explorador llega a una zona alta y despejada conocida como el Mirador de Mapeo. Desde allí, el cielo está limpio y puede ver los territorios que ha mencionado en su bitácora: temas, ideas recurrentes, intereses personales, comunidades, referentes visuales, autores, e incluso palabras que ha anotado sin saber por qué.
En el centro del mirador hay una gran roca plana donde otros exploradores han trazado mapas con carbón, cuerdas y símbolos. Ahora es su turno: debe dibujar su propia cartografía, conectando esos puntos que hasta ahora parecían aislados. Solo cuando sepa cómo se relacionan entre sí, podrá avanzar con firmeza.
`;

const ChapterSystemMessage = new SystemMessage(
  SystemMessagePrompt + ChapterPrompt,
);

export function chapter4GraphFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkpointer: PostgresSaver,
) {
  const chapterIntro = async (state: StateType) => {
    const prompt = ChatPromptTemplate.fromMessages([
      ChapterSystemMessage,
      [
        'system',
        `Acabas de llegar con el usuario {nickname} al Mirador de Mapeo. Explícale al usuario el lugar en el que están. Solo limitate a describir el mirador, no le expliques el objetivo de la parada al usuario aún.`,
      ],
    ]);
    const chain = prompt.pipe(llm.withConfig({ tags: [RESPONSE_NODE] }));
    const response = await chain.invoke({
      nickname: state.userNickname || state.username,
    });
    return { messages: [response] };
  };

  const graphBuilder = new StateGraph(StateAnnotation)
    .addNode('chapterIntro', chapterIntro)
    .addEdge(START, 'chapterIntro');
  return graphBuilder.compile({ checkpointer });
}
