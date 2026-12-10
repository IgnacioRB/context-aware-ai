# OffChat — Browser-Native Context-Aware AI

A 100% client-side, offline-capable PWA featuring a **local LLM** (WebGPU), **semantic memory retrieval**, and **persistent local storage**. After the initial model download, everything runs in the browser — no backend, no API keys, no per-token cost, and no user data leaving the device.

> Built upon the Binary Studio Academy **Context-Aware AI** starter repository, with the context-engineering core (`TODO(student)`) and memory management extensions implemented to support long conversations within strict token and VRAM budgets.

## What Was Implemented

1. **Token Budgeting (`src/utils/tokens.ts`)**
   - Estimates token counts using character-length heuristics.
   - Splits the context window into proportional per-section budgets (System Prompt, Rolling Summary, Retrieved Snippets, Recent Buffer, and User Reserve).
   - Implements `trimToTokenBudget`, `selectMessagesForSummary`, and a threshold trigger (`needsSummary`) to compact history before overflowing the context window.

2. **Semantic Retrieval & Scoring (`src/embed/retriever.ts`)**
   - Implements `cosineSimilarity` over normalized embedding vectors.
   - Adds `calculateRecencyBoost` with logarithmic time decay so recent context remains weighted without discarding older relevant facts.
   - Combines semantic relevance and recency (`alpha` and `beta` weighting) in `calculateCombinedScore` for `retrieveRelevant`.

3. **Context Assembly (`src/llm/context.ts`)**
   - Assembles prompts in layer order (`System → Rolling Summary → Retrieved Snippets → Recent Buffer`) within each section's token budget.
   - Deduplicates recent turns against summarized history using timestamps (`upToTs`) and degrades gracefully when budgets are tight.

4. **Additional Features Implemented**
   - **Fact Deduplication & Injection (`src/llm/facts.ts` & `src/llm/context.ts`)**: Deduplicates extracted facts on persistence and injects relevant facts into the system context so they inform responses.
   - **Bounded Memory (`src/llm/summary.ts` & `src/llm/context.ts`)**: Caps rolling summary and context token growth to keep inference predictable within model context limits.

## Features

- Local LLM inference via **WebLLM** (`@mlc-ai/web-llm`) on WebGPU inside a Web Worker.
- Local embeddings via **transformers.js** (`@huggingface/transformers`).
- Client-side HNSW vector index via **hnswlib-wasm**.
- Three-tier memory (recent buffer, rolling summary, semantic retrieval) with token budgeting.
- Persistent storage via **Dexie / IndexedDB** and offline PWA support via `vite-plugin-pwa` (Workbox).
- **Memory Inspector** panel to inspect retrieved snippets and assembled prompt context.

## Tech Stack

React 19 · TypeScript · Vite · `@mlc-ai/web-llm` · `@huggingface/transformers` · `hnswlib-wasm` · `dexie` · `vite-plugin-pwa` (Workbox) · Vitest.

## Requirements

- **Chrome or Edge 113+** — WebGPU is required for local LLM execution (Safari and Firefox are not supported).
- The default model (`gemma-2-2b`) downloads ~1.2 GB on first run and is cached locally for subsequent offline use.
- The memory model, WebGPU specifics, and browser support are covered in depth in the lecture materials.

## Getting Started

```bash
git clone https://github.com/IgnacioRB/context-aware-ai.git
cd context-aware-ai
npm install
npm run dev      # http://localhost:5173
```

Other available scripts: `npm run build`, `npm run preview`, `npm run typecheck`, `npm run lint`, `npm run test`.

> Note: A production `npm run build` may require increasing the Workbox precache size limit in `vite.config.ts` (or excluding the ~21.6 MB ONNX-runtime WASM asset from precaching).

## Troubleshooting

- **Cache / Loading Errors**: Open browser DevTools → Application/Storage, adjust storage quota if needed or clear site storage and reload so cached model assets load cleanly.
- **Runtime / Streaming Errors**: Refresh the page or restart the dev server (`Ctrl+C` and `npm run dev`).

## Project Structure

```text
src/
  components/   Chat UI + Memory Inspector
  llm/          WebLLM worker, context assembly, summary, facts, prompts, token config
  embed/        Embeddings worker, HNSW index, retriever
  memory/       Memory orchestration (read/write paths)
  db/           Dexie schema + operations
  state/        React Context store
  pwa/          Service worker + storage helpers
  utils/        Token budgeting, trace logger
```

## Turn Lifecycle

On each user message, the read path checks if summarization is needed, retrieves relevant past snippets, assembles the prompt (`system + summary + snippets + recent buffer`) within budget, and streams the response. Afterwards, a background write path embeds new messages and extracts durable facts without blocking the UI.
