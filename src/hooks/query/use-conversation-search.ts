import { useQuery } from "@tanstack/react-query";

import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import EventService from "#/api/event-service/event-service.api";
import { useDebounce } from "#/hooks/use-debounce";

const PAGE_SIZE = 100;
const MAX_PAGES_PER_ARCHIVE = 12;
const MAX_CONVERSATIONS = 250;
const CONTENT_CONCURRENCY = 6;
const EVENTS_PER_CONVERSATION = 4;

export interface ConversationSearchSnippet {
  eventId: string;
  text: string;
  timestamp: string | null;
}

export interface ConversationSearchHit {
  conversation: AppConversation;
  titleMatch: boolean;
  snippets: ConversationSearchSnippet[];
}

export interface ConversationSearchResult {
  results: ConversationSearchHit[];
  scanned: number;
  total: number;
  truncated: boolean;
}

function eventText(event: unknown): string {
  if (!event || typeof event !== "object") return "";
  const value = event as Record<string, any>;
  const content = value.llm_message?.content ?? value.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const joined = content
      .map((part) => (typeof part === "string" ? part : (part?.text ?? "")))
      .filter(Boolean)
      .join(" ");
    if (joined) return joined;
  }
  if (value.action) {
    try {
      return JSON.stringify(value.action);
    } catch {
      return String(value.action);
    }
  }
  if (value.observation) {
    try {
      return JSON.stringify(value.observation);
    } catch {
      return String(value.observation);
    }
  }
  return "";
}

function makeSnippet(text: string, query: string): string {
  const normalized = text.toLowerCase();
  const at = normalized.indexOf(query);
  const start = Math.max(0, at >= 0 ? at - 80 : 0);
  const clipped = text
    .slice(start, start + 260)
    .replace(/\s+/g, " ")
    .trim();
  return start > 0 ? `…${clipped}` : clipped;
}

async function listConversations(): Promise<{
  conversations: AppConversation[];
  truncated: boolean;
}> {
  const byId = new Map<string, AppConversation>();
  let truncated = false;

  for (const archived of [false, true]) {
    let pageId: string | undefined;
    for (let page = 0; page < MAX_PAGES_PER_ARCHIVE; page += 1) {
      const result = await AgentServerConversationService.searchConversations(
        PAGE_SIZE,
        pageId,
        { archived },
      );
      for (const conversation of result.items ?? []) {
        byId.set(conversation.id, conversation);
      }
      pageId = result.next_page_id ?? undefined;
      if (!pageId) break;
      if (page === MAX_PAGES_PER_ARCHIVE - 1) truncated = true;
    }
  }

  const conversations = [...byId.values()].sort((a, b) =>
    String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")),
  );
  return {
    conversations: conversations.slice(0, MAX_CONVERSATIONS),
    truncated: truncated || conversations.length > MAX_CONVERSATIONS,
  };
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => run()),
  );
  return results;
}

async function searchOne(
  conversation: AppConversation,
  query: string,
  titleMatch: boolean,
): Promise<ConversationSearchHit> {
  if (titleMatch) {
    return { conversation, titleMatch: true, snippets: [] };
  }
  try {
    const page = await EventService.searchEvents(conversation.id, null, null, {
      body: query,
      limit: EVENTS_PER_CONVERSATION,
      sortOrder: "TIMESTAMP_DESC",
    });
    const snippets: ConversationSearchSnippet[] = [];
    for (const event of page.items ?? []) {
      const text = eventText(event);
      if (!text || !text.toLowerCase().includes(query)) continue;
      const value = event as Record<string, any>;
      snippets.push({
        eventId: String(value.id ?? ""),
        text: makeSnippet(text, query),
        timestamp: value.timestamp ? String(value.timestamp) : null,
      });
      if (snippets.length >= 2) break;
    }
    return { conversation, titleMatch: false, snippets };
  } catch {
    return { conversation, titleMatch: false, snippets: [] };
  }
}

export function useConversationSearch(query: string) {
  const debouncedQuery = useDebounce(query.trim(), 300);
  const normalizedQuery = debouncedQuery.toLowerCase();

  return useQuery<ConversationSearchResult>({
    queryKey: ["conversation-search", normalizedQuery],
    enabled: normalizedQuery.length >= 2,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { conversations, truncated } = await listConversations();
      const titleMatches = new Set(
        conversations
          .filter((conversation) =>
            String(conversation.title ?? "")
              .toLowerCase()
              .includes(normalizedQuery),
          )
          .map((conversation) => conversation.id),
      );
      const candidates = conversations.slice(0, MAX_CONVERSATIONS);
      const hits = await mapLimit(
        candidates,
        CONTENT_CONCURRENCY,
        (conversation) =>
          searchOne(
            conversation,
            normalizedQuery,
            titleMatches.has(conversation.id),
          ),
      );
      const results = hits
        .filter((hit) => hit.titleMatch || hit.snippets.length > 0)
        .sort((a, b) => {
          if (a.titleMatch !== b.titleMatch) return a.titleMatch ? -1 : 1;
          return String(b.conversation.updated_at ?? "").localeCompare(
            String(a.conversation.updated_at ?? ""),
          );
        });
      return {
        results,
        scanned: candidates.length,
        total: conversations.length,
        truncated,
      };
    },
  });
}
