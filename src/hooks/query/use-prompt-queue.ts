import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { ConversationClient } from "@openhands/typescript-client/clients";
import type {
  ConversationInfo,
  UpdateConversationRequest,
} from "@openhands/typescript-client";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { useActiveBackend } from "#/contexts/active-backend-context";

export interface PendingPrompt {
  id: string;
  text: string;
}

export const PROMPT_QUEUE_ACTION = {
  EARLIER: "earlier",
  LATER: "later",
  REMOVE: "remove",
} as const;

export type PromptQueueAction =
  (typeof PROMPT_QUEUE_ACTION)[keyof typeof PROMPT_QUEUE_ACTION];

type QueueInfo = ConversationInfo & {
  pending_user_prompts?: PendingPrompt[] | null;
};

type QueueUpdate = UpdateConversationRequest & {
  prompt_queue_edit: { id: string; action: PromptQueueAction };
};

export function usePromptQueue(conversationId?: string) {
  const { backend } = useActiveBackend();
  const queryClient = useQueryClient();
  const origin = useRef({ conversationId, backendId: backend.id });
  if (origin.current.conversationId !== conversationId) {
    origin.current = { conversationId, backendId: backend.id };
  }
  const enabled =
    backend.kind === "local" &&
    !!backend.host &&
    !!conversationId &&
    origin.current.backendId === backend.id;
  const clientOptions = enabled
    ? getAgentServerClientOptions({
        host: backend.host,
        apiKey: backend.apiKey,
      })
    : undefined;
  const queryKey = [
    "promptQueue",
    backend.id,
    backend.connectionRevision,
    conversationId,
  ];
  // The connection revision covers changes to the API key without caching it.
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  const query = useQuery({
    queryKey,
    enabled,
    retry: false,
    refetchInterval: ({ state }) =>
      Array.isArray(state.data) ? (state.data.length ? 2500 : 8000) : false,
    queryFn: async () => {
      const client = new ConversationClient(clientOptions!);
      const detail = await client.getConversation<QueueInfo>(conversationId!);
      return detail.pending_user_prompts ?? null;
    },
  });
  const edit = useMutation({
    mutationKey: queryKey,
    mutationFn: async (prompt_queue_edit: QueueUpdate["prompt_queue_edit"]) => {
      const client = new ConversationClient(clientOptions!);
      const update: QueueUpdate = { prompt_queue_edit };
      const detail: QueueInfo = await client.updateConversation(
        conversationId!,
        update,
      );
      return detail.pending_user_prompts ?? null;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  return {
    prompts: enabled ? query.data : undefined,
    edit,
    submit:
      enabled && Array.isArray(query.data)
        ? async (text: string, imageUrls: string[]) => {
            const client = new ConversationClient(clientOptions!);
            await client.sendEvent(
              conversationId!,
              {
                role: "user",
                content: [
                  { type: "text", text },
                  ...(imageUrls.length
                    ? [{ type: "image", image_urls: imageUrls }]
                    : []),
                ],
              },
              { run: true },
            );
            void queryClient.invalidateQueries({ queryKey });
          }
        : undefined,
  };
}
