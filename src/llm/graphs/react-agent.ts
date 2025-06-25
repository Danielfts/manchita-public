import { PGVectorStore } from '@langchain/community/vectorstores/pgvector';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { AzureChatOpenAI } from '@langchain/openai';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { createReactAgent } from '@langchain/langgraph/prebuilt';

export function reactAgentFactory(
  llm: AzureChatOpenAI,
  vectorStore: PGVectorStore,
  checkPointer: PostgresSaver,
) {
  const retrieveSchema = z.object({
    query: z.string(),
  });
  const retrieve = tool(
    async ({ query }) => {
      const retrievedDocs = await vectorStore!.similaritySearch(query, 4);
      const serialized = retrievedDocs
        .map(
          (doc) =>
            `Loc: ${JSON.stringify(doc.metadata.loc)}\nSource: ${doc.metadata.source}\nContent: ${doc.pageContent}`,
        )
        .join('\n');
      return [serialized, retrievedDocs];
    },
    {
      name: 'retrieve',
      description: 'Retrieve information related to a query',
      schema: retrieveSchema,
      responseFormat: 'content_and_artifact',
    },
  );
  return createReactAgent({
    llm: llm,
    tools: [retrieve],
    checkpointer: checkPointer,
  });
}
