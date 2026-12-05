import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { PromptQueue } from "#/components/features/chat/prompt-queue";
import { usePromptQueue } from "#/hooks/query/use-prompt-queue";
import { server } from "#/mocks/node";

vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => ({
    backend: {
      id: "queue-local",
      kind: "local",
      host: "http://queue.test",
      connectionRevision: 0,
    },
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function QueueView() {
  const queue = usePromptQueue("conversation-1");
  return queue.prompts ? (
    <PromptQueue
      prompts={queue.prompts}
      onEdit={(id, action) => queue.edit.mutate({ id, action })}
      isUpdating={queue.edit.isPending}
      hasError={queue.edit.isError}
    />
  ) : null;
}

function mount() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <QueueView />
    </QueryClientProvider>,
  );
}

describe("Message queue", () => {
  it("loads saved prompts and edits their order on the server", async () => {
    const user = userEvent.setup();
    let saved = [
      { id: "p1", text: "First waiting message" },
      { id: "p2", text: "Second waiting message" },
    ];
    const url = "http://queue.test/api/conversations/conversation-1";
    const edits: unknown[] = [];
    server.use(
      http.get(url, () => HttpResponse.json({ pending_user_prompts: saved })),
      http.patch(url, async ({ request }) => {
        const body = await request.json();
        edits.push(body);
        if (edits.length === 1) saved = [saved[1]!, saved[0]!];
        else saved = saved.slice(0, 1);
        return HttpResponse.json({ success: true });
      }),
    );

    const view = mount();
    const second = await screen.findByText("Second waiting message");
    await user.click(
      within(second.closest("li")!).getByRole("button", { name: /MOVE_UP/ }),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")[0]).toHaveTextContent(
        "Second waiting message",
      ),
    );
    await user.click(
      within(screen.getAllByRole("listitem")[1]!).getByRole("button", {
        name: /REMOVE/,
      }),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(1),
    );
    expect(edits).toEqual([
      { prompt_queue_edit: { id: "p2", action: "earlier" } },
      { prompt_queue_edit: { id: "p1", action: "remove" } },
    ]);
    view.unmount();
    mount();
    expect(await screen.findByText("Second waiting message")).toBeVisible();
    expect(screen.queryByText("First waiting message")).not.toBeInTheDocument();
  });
});
