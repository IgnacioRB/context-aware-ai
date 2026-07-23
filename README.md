# OffChat — Context-Aware AI homework starter

A 100% client-side, offline-capable PWA: an "infinite" chat with a **local LLM** (WebGPU), **semantic memory retrieval**, and **persistent local storage**. After the first model download everything runs in the browser — no backend, no API keys, no per-token cost, no data leaving the device.

> **Completed Solution** for the Binary Studio Academy **Context-Aware AI** homework. All context-engineering core stubs (`TODO(student)`) have been fully implemented, adding robust memory management, token budgeting, and fact persistence.

## The task

Theses stubs were implemented in these files (the lecture materials explain each one):

1. **`src/utils/tokens.ts`** — token budgeting: estimate token counts, split the context window into per-section allowances, trim to fit, decide when to summarize.
2. **`src/embed/retriever.ts`** — retrieval scoring: `cosineSimilarity`, `calculateRecencyBoost`, `calculateCombinedScore` (used by `retrieveRelevant`).
3. **`src/llm/context.ts`** — `assembleContext`: build the prompt (system → rolling summary → retrieved snippets → recent buffer) within the token budget, de-dup by timestamp, trim gracefully. _(The capstone.)_

## What was implemented

1. **Token Budgeting (`src/utils/tokens.ts`)**:
   - Estimated token counts using standard character heuristics.
   - Split the context window into strict per-section allowances (System Prompt, Rolling Summary, Retrieval Snippets, Recent Buffer, and User Reserve).
   - Implemented dynamic trimmers (`trimToTokenBudget`, `selectMessagesForSummary`) and a summary trigger threshold.
2. **Semantic Retrieval & Scoring (`src/embed/retriever.ts`)**:
   - Implemented `cosineSimilarity` for vector matching.
   - Added `calculateRecencyBoost` using logarithmic time decay.
   - Implemented `calculateCombinedScore` to balance semantic relevance and recency (`alpha` & `beta` weighting).
3. **Context Assembly (`src/llm/context.ts`)**:
   - Built layer-ordered context assembly (System → Rolling Summary → Retrieved Snippets → Recent Buffer) within strict token budgets, handling de-duplication and graceful trimming.
4. **Extra Credit Features Implemented**:
   - **Fix Duplicate Facts & Wire Facts (`src/llm/facts.ts` & `src/llm/context.ts`)**: De-duplicated facts upon saving and successfully injected them directly into the system prompt context so they dynamically influence assistant answers.
   - **Bound the Memory (`src/llm/summary.ts` & `src/llm/context.ts`)**: Hard-capped the rolling summary and context tokens to prevent infinite growth and protect the model's context window.

## Features

- Local LLM inference via **WebLLM** (`@mlc-ai/web-llm`) on WebGPU, in a Web Worker.
- Local text **embeddings** via **transformers.js** (`@huggingface/transformers`).
- In-browser **vector index** (HNSW) via **hnswlib-wasm**.
- Three-tier memory — recent buffer + rolling summary + semantic retrieval — assembled within a token budget.
- Persistent storage via **Dexie / IndexedDB**; offline support via a service worker (vite-plugin-pwa).
- A **Memory Inspector** panel that visualizes what was retrieved and what was sent to the model.

## Tech stack

React 19 · TypeScript · Vite · `@mlc-ai/web-llm` · `@huggingface/transformers` · `hnswlib-wasm` · `dexie` · vite-plugin-pwa (Workbox) · Vitest.

## Requirements

- **Chrome or Edge 113+** — WebGPU is required for the LLM (Safari/Firefox are not supported).
- The default model (`gemma-2-2b`) downloads ~1.2 GB on first run, then is cached for offline use.

## Troubleshooting

If you encounter issues while running or loading the local model, try the following steps:

- **Cache Issues / Loading Errors**: If a cache or loading error occurs, open your browser developer tools, go to the Application/Storage tab, and use **Simulate custom storage quota** to a higher cache storage or clear storage/refresh to ensure the model assets reach a higher cache level to function correctly.
- **Unexpected Runtime Errors**: If any other unexpected error pops up during inference or streaming, perform a full restart by refreshing the browser page and restarting your development server (`Ctrl+C` and run `npm run dev` again).

## Getting started

```sh
npm install
npm run dev      # http://localhost:5173
```

Other scripts: `npm run build`, `npm run preview`, `npm run typecheck`, `npm run lint`, `npm run test`.

> A production `npm run build` currently needs the Workbox precache size limit in `vite.config.ts` raised above the ~21.6 MB ONNX-runtime WASM (or that file excluded from precache).

## Project structure

```
src/
  components/   Chat UI + Memory Inspector
  llm/          WebLLM worker, context assembly, summary, facts, prompts, token config
  embed/        embeddings worker, HNSW index, retriever
  memory/       memory orchestration (read/write paths)
  db/           Dexie schema + operations
  state/        React Context store
  pwa/          service worker + storage helpers
  utils/        token budgeting, trace logger
```

## How it works (one turn)

On each user message: summarize old turns if needed → retrieve relevant past snippets → assemble the prompt context (system + summary + snippets + recent buffer) within the token budget → stream the reply. Afterwards, in the background: embed the new messages and extract durable facts.

The memory model, WebGPU specifics, and browser support are covered in depth in the lecture materials.
