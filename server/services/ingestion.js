import path from "path";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { OpenAIEmbeddings } from "@langchain/openai";
import { QdrantVectorStore } from "@langchain/qdrant";

/**
 * Loads a document (PDF or TXT), splits it into chunks,
 * embeds each chunk, and upserts into a fresh Qdrant collection.
 *
 * Returns the collectionId, total chunks, and page count so the
 * frontend can show meaningful stats.
 */
export async function ingestDocument(file) {
  const ext = path.extname(file.originalname).toLowerCase();

  // --- 1. Load raw documents ---
  let docs;
  if (ext === ".pdf") {
    const loader = new PDFLoader(file.path, { splitPages: true });
    docs = await loader.load();
  } else {
    // plain text — treat the whole file as one "page"
    const content = fs.readFileSync(file.path, "utf-8");
    docs = [{ pageContent: content, metadata: { source: file.originalname, page: 1 } }];
  }

  const pageCount = docs.length;

  // --- 2. Chunk ---
  // RecursiveCharacterTextSplitter tries to split on paragraphs first,
  // then newlines, then sentences, then words — so chunks stay semantically meaningful.
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 200,
  });

  const chunks = await splitter.splitDocuments(docs);

  // --- 3. Embed + store in Qdrant ---
  const embeddings = new OpenAIEmbeddings({
    model: "text-embedding-3-large",
    apiKey: process.env.OPENAI_API_KEY,
  });

  // Each upload gets its own collection so different docs don't bleed into each other
  const collectionId = `doc-${uuidv4()}`;

  const qdrantConfig = {
    url: process.env.QDRANT_URL || "http://localhost:6333",
    collectionName: collectionId,
    ...(process.env.QDRANT_API_KEY ? { apiKey: process.env.QDRANT_API_KEY } : {}),
  };

  await QdrantVectorStore.fromDocuments(chunks, embeddings, qdrantConfig);

  console.log(`✅  Indexed "${file.originalname}" — ${chunks.length} chunks into [${collectionId}]`);

  return {
    collectionId,
    chunkCount: chunks.length,
    pageCount,
  };
}
