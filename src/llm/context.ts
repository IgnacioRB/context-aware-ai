import { type Message, type Summary, type Fact } from '../db/db';
import { SYSTEM_PROMPT } from './prompts';
import { type RetrievalResult } from '../embed/retriever';
import {
  estimateTokens as estimateTokensUtil,
  calculateTokenBudget,
  trimToTokenBudget,
} from '../utils/tokens';
import { traceLogger } from '../utils/trace-logger';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Estimate token count for a text string
 * Heuristic: ~4 characters per token for English text
 */
export function estimateTokens(text: string): number {
  return estimateTokensUtil(text);
}

/**
 * Validate user input length based on token budget
 * Returns error message if input exceeds limit, null otherwise
 */
export function validateUserInput(text: string, maxInputTokens?: number): string | null {
  const tokens = estimateTokens(text);
  const budget = calculateTokenBudget(maxInputTokens ?? 2000);

  if (tokens > budget.userMessageReserve) {
    return `Message too long: ${tokens} tokens (max ${budget.userMessageReserve} tokens). Please shorten your message.`;
  }

  return null;
}

/**
 * Context assembly configuration
 */
export interface ContextConfig {
  maxInputTokens: number;
  summary?: Summary | null;
  retrievedSnippets?: RetrievalResult[];
  facts?: Fact[];
}

/**
 * Assembles context for LLM generation with dynamic token budget.
 * Phase 5: Full memory system with summary + retrieval + buffer
 *
 * Context structure:
 * 1. System prompt
 * 2. Rolling summary (if exists)
 * 3. Retrieved snippets (from semantic search)
 * 4. Recent buffer messages
 * 5. New user message (added by caller)
 */

function formatSnippets(snippets: RetrievalResult[]): string[] {
  const formatted: string[] = [];
  for (let i = 0; i < snippets.length; i++) {
    const snippet = snippets[i];
    const timeAgo = getTimeAgo(snippet.message.timestamp);
    formatted.push(`[${i + 1}] (${timeAgo}, relevance: ${snippet.score.toFixed(2)}): ${snippet.message.text}`);
  }
  return formatted;
}

function dropWeakestUntilFits(snippets: string[], retrievalBudget: number): string[] {
  const kept: string[] = [];
  let used = 0;
  for (const snippet of snippets) {
    const t = estimateTokens(snippet);
    if (used + t > retrievalBudget) {
      break;
    }
    kept.push(snippet);
    used += t;
  }
  return kept;
}

function dropTurnsAlreadyInSummary(recentMessages: Message[], summary: Summary | null): Message[] {
  if (!summary) {
    return recentMessages;
  }
  return recentMessages.filter((m) => m.timestamp > summary.upToTs);
}

export function assembleContext(
  recentMessages: Message[],
  config: ContextConfig
): ChatMessage[] {
  // TODO(student): build the prompt context in layer order (system -> rolling summary -> retrieved snippets -> recent buffer) within the per-section token budget, de-duplicating by timestamp and trimming gracefully when space runs out. See the lecture materials.
  const { maxInputTokens, summary, retrievedSnippets = [], facts = [] } = config;
  const budget = calculateTokenBudget(maxInputTokens);
  const context: ChatMessage[] = [];

  let systemText = SYSTEM_PROMPT;

  if (summary && summary.text) {
    let summaryText = summary.text;
    if (estimateTokens(summaryText) > budget.summary) {
      const maxChar = budget.summary * 4;
      summaryText = "..." + summaryText.slice(-maxChar);
    }
    systemText += `\n\nSummary of earlier conversation:\n${summaryText}`;
  }

  if (facts.length > 0) {
    const formattedFacts = [...facts]
      .reverse()
      .map(f => `- ${f.key}: ${f.value}`);

    const factsBudget = Math.max(100, budget.systemPrompt);
    const keptFacts = dropWeakestUntilFits(formattedFacts, factsBudget);

    if (keptFacts.length > 0) {
      systemText += `\n\nKey facts learned about the user:\n${keptFacts.join('\n')}`;
    }
  }

  if (retrievedSnippets.length > 0) {
    const formattedSnippets = formatSnippets(retrievedSnippets);
    const keptSnippets = dropWeakestUntilFits(formattedSnippets, budget.retrieval);

    if (keptSnippets.length > 0) {
      systemText += '\n\nRelevant context from past conversation:\n' + keptSnippets.join('\n');
    }
  }

  context.push({ role: 'system', content: systemText });

  const unsummarizedMessages = dropTurnsAlreadyInSummary(recentMessages, summary || null);
  const trimmedBuffer = trimToTokenBudget(unsummarizedMessages, budget.buffer);

  for (const msg of trimmedBuffer) {
    context.push({
      role: msg.role as 'user' | 'assistant' | 'system',
      content: msg.text,
    });
  }

  traceLogger.info('ContextAssembly', 'Context assembled successfully', {
    totalMessages: context.length,
    hasSummary: !!summary,
    snippetsIncluded: retrievedSnippets.length,
    bufferCount: trimmedBuffer.length,
    estimatedSystemTokens: estimateTokens(systemText),
  });

  return context;
}

/**
 * Get human-readable time ago string
 */
function getTimeAgo(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;

  const minutes = Math.floor(diff / (1000 * 60));
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (minutes > 0) return `${minutes}m ago`;
  return 'just now';
}
