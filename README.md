# DocChat — RAG-Powered Document Q&A

> Upload any PDF or text file. Ask questions. Get answers grounded in your document — not the internet.

---

## What it does

DocChat is a full RAG (Retrieval-Augmented Generation) pipeline. The moment you upload a document it gets:

1. **Loaded** — PDF pages extracted with LangChain's `PDFLoader`, or TXT read directly
2. **Chunked** — split into 1,000-character pieces with 200-character overlap via `RecursiveCharacterTextSplitter`
3. **Embedded** — each chunk turned into a vector using OpenAI `text-embedding-3-large`
4. **Stored** — upserted into a dedicated Qdrant collection (one per upload)

When you ask a question:

1. The question is embedded with the same model
2. The top-5 most similar chunks are retrieved from Qdrant
3. Those chunks (with page numbers) are injected into a strict system prompt
4. `gpt-4.1-mini` answers using only the provided context — no filling gaps from memory
5. Source page numbers are returned alongside the answer

---

## Tech Stack

| Layer | Tool |
|---|---|
| Runtime | Node.js (ES modules) |
| Server | Express |
| File Upload | Multer |
| PDF Loading | `@langchain/community` PDFLoader |
| Chunking | `@langchain/textsplitters` RecursiveCharacterTextSplitter |
| Embeddings | `@langchain/openai` — `text-embedding-3-large` |
| Vector DB | Qdrant |
| LLM | OpenAI `gpt-4.1-mini` |
| Frontend | Vanilla HTML / CSS / JS |

---

## Chunking Strategy

`RecursiveCharacterTextSplitter` with:
- `chunkSize: 1000` — keeps chunks small enough to be specific but large enough for context
- `chunkOverlap: 200` — ensures sentences at chunk boundaries aren't cut off

The splitter tries to break on `\n\n` (paragraphs) first, then `\n`, then `.`, then ` ` — so chunks stay semantically coherent instead of splitting mid-sentence.

---

## Local Setup

### Prerequisites
- Node.js 18+
- Docker (for local Qdrant)
- OpenAI API key

### 1. Clone & install

```bash
git clone <your-repo-url>
cd GenAi-Assignment-3
npm install
```

### 2. Start Qdrant

```bash
docker run -p 6333:6333 -p 6334:6334 qdrant/qdrant
```

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env and add your OPENAI_API_KEY
```

### 4. Run

```bash
npm run dev
# Open http://localhost:3000
```

---

## Deployment (Render + Qdrant Cloud)

### Qdrant Cloud

1. Sign up at [cloud.qdrant.io](https://cloud.qdrant.io) (free tier — 1 GB)
2. Create a cluster and copy the **URL** and **API key**

### Render

1. Push this repo to GitHub
2. Create a new **Web Service** on [render.com](https://render.com)
3. Build command: `npm install`
4. Start command: `npm start`
5. Add environment variables:
   - `OPENAI_API_KEY`
   - `QDRANT_URL` — your Qdrant Cloud cluster URL
   - `QDRANT_API_KEY` — your Qdrant Cloud API key

---

## Project Structure

```
├── server/
│   ├── index.js              # Express server + static file serving
│   ├── routes/
│   │   ├── upload.js         # POST /api/upload
│   │   └── chat.js           # POST /api/chat
│   └── services/
│       ├── ingestion.js      # Load → chunk → embed → store
│       └── rag.js            # Retrieve → generate
├── public/
│   ├── index.html            # SPA shell
│   ├── style.css             # Dark-mode design system
│   └── app.js                # Upload flow + chat UI
├── .env.example
└── package.json
```

---

## Assignment Notes

- **Chunking strategy**: `RecursiveCharacterTextSplitter` (documented above)
- **Vector DB**: Qdrant — each uploaded document gets its own isolated collection
- **Grounding**: the system prompt explicitly forbids using general knowledge; if the answer isn't in the context, the model says so
- **Both PDF and TXT** supported
