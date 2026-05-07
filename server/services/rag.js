import { OpenAIEmbeddings } from "@langchain/openai";
import { QdrantVectorStore } from "@langchain/qdrant";
import OpenAI from "openai";

// lazy — we instantiate inside the function so the module loads fine even
// when OPENAI_API_KEY hasn't been set yet (e.g. during local test starts)
function getOpenAI() {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

/**
 * Given a user question and the Qdrant collection for their document,
 * retrieves the most relevant chunks and asks the LLM to answer
 * strictly from that context.
 */
export async function answerQuestion(question, collectionId) {
  // --- 1. Connect to the right collection ---
  const embeddings = new OpenAIEmbeddings({
    model: "text-embedding-3-large",
    apiKey: process.env.OPENAI_API_KEY,
  });

  const qdrantConfig = {
    url: process.env.QDRANT_URL || "http://localhost:6333",
    collectionName: collectionId,
    ...(process.env.QDRANT_API_KEY ? { apiKey: process.env.QDRANT_API_KEY } : {}),
  };

  const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, qdrantConfig);

  // --- 2. Retrieve top-5 relevant chunks ---
  const retriever = vectorStore.asRetriever({ k: 5 });
  const relevantChunks = await retriever.invoke(question);

  if (!relevantChunks.length) {
    return {
      answer: "I couldn't find any relevant information in the document for that question.",
      sources: [],
    };
  }

  // --- 3. Build context string with page numbers ---
  const contextBlocks = relevantChunks.map((chunk, i) => {
    const page = chunk.metadata?.page ?? chunk.metadata?.loc?.pageNumber ?? "?";
    return `[Chunk ${i + 1} | Page ${page}]\n${chunk.pageContent}`;
  });

  const context = contextBlocks.join("\n\n---\n\n");

  // --- 4. Call the LLM with a strict grounding prompt ---
  const systemPrompt = `You are a document assistant. Your job is to answer the user's question using ONLY the context excerpts provided below — extracted from the document they uploaded.

Rules:
- If the answer is clearly in the context, answer concisely and accurately.
- If the context contains partial information, use what's there and say so.
- If the answer is NOT in the context at all, say: "I don't see that information in the document."
- Never use your general knowledge to fill gaps. Stick to the document.
- When relevant, mention which page the information came from.

Context from document:
${context}`;

  const response = await getOpenAI().chat.completions.create({
    model: "gpt-4.1-mini",
    temperature: 0.2,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: question },
    ],
  });

  const answer = response.choices[0].message.content;

  // pull out unique page numbers for the frontend to display as source citations
  const sources = [
    ...new Set(
      relevantChunks
        .map((c) => c.metadata?.page ?? c.metadata?.loc?.pageNumber)
        .filter((p) => p !== undefined && p !== null)
    ),
  ].sort((a, b) => a - b);

  return { answer, sources };
}
