import { describe, expect, it, vi } from "vitest";
import { recallConversationMemory } from "../../scripts/memory-recall-hook.mjs";

describe("automatic workspace memory", () => {
  const event = {
    working_dir: "/workspace/device-controls",
    message: "Which orientation should the device controls use?",
    session_id: "current-session",
  };

  it("requests workspace-only lessons and recovers relevant, redacted context", async () => {
    const secret = `ghp_${"x".repeat(36)}`;
    const fetchMemory = vi.fn<typeof fetch>().mockImplementation(async () =>
      Response.json({
        result: {
          points: [
            {
              payload: {
                document: `Device controls use portrait orientation. ${secret}`,
                metadata: { type: "conversation-summary" },
              },
            },
            {
              payload: {
                document: "Newest dependency versions.",
                metadata: { type: "conversation-summary" },
              },
            },
          ],
        },
      }),
    );

    const context = await recallConversationMemory(
      event,
      { QDRANT_URL: "http://qdrant:6333" },
      fetchMemory,
    );
    const filter = JSON.parse(
      String(fetchMemory.mock.calls[0][1]?.body),
    ).filter;
    expect(filter.must).toContainEqual({
      should: [
        {
          key: "metadata.workspace",
          match: { value: event.working_dir },
        },
        { is_empty: { key: "metadata.workspace" } },
      ],
    });
    expect(filter.must).toContainEqual({ is_empty: { key: "metadata.scope" } });
    expect(filter.must_not).toContainEqual({
      key: "metadata.conversation_id",
      match: { value: event.session_id },
    });
    expect(context.additionalContext).toContain("portrait orientation");
    expect(context.additionalContext).not.toContain(secret);
    expect(context.additionalContext).not.toContain("dependency versions");
  });

  it("proceeds without extra context when memory is unavailable", async () => {
    const fetchMemory = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("offline"));
    expect(
      await recallConversationMemory(
        event,
        { QDRANT_URL: "http://qdrant:6333" },
        fetchMemory,
      ),
    ).toEqual({});
  });
});
