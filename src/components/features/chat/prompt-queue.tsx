import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import {
  PROMPT_QUEUE_ACTION,
  type PendingPrompt,
  type PromptQueueAction,
} from "#/hooks/query/use-prompt-queue";

export function PromptQueue({
  prompts,
  onEdit,
  isUpdating,
  hasError,
}: {
  prompts: PendingPrompt[];
  onEdit: (id: string, action: PromptQueueAction) => void;
  isUpdating: boolean;
  hasError: boolean;
}) {
  const { t } = useTranslation("openhands");
  if (prompts.length === 0 && !hasError) return null;
  return (
    <details open className="mb-2 rounded-lg border border-border px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">
        {t(I18nKey.CHAT_INTERFACE$PROMPT_QUEUE)} ({prompts.length})
      </summary>
      {hasError && (
        <p role="alert" className="text-sm text-text-tertiary">
          {t(I18nKey.CHAT_INTERFACE$PROMPT_QUEUE_UPDATE_FAILED)}
        </p>
      )}
      <ol className="mt-1 max-h-36 overflow-y-auto">
        {prompts.map((prompt, index) => (
          <li key={prompt.id} className="flex items-center gap-2 py-1 text-sm">
            <span className="flex-1 truncate" title={prompt.text}>
              {prompt.text || t(I18nKey.CHAT_INTERFACE$MESSAGE_QUEUED)}
            </span>
            {(
              [
                {
                  action: PROMPT_QUEUE_ACTION.EARLIER,
                  icon: ArrowUp,
                  label: I18nKey.CHAT_INTERFACE$PROMPT_QUEUE_MOVE_UP,
                  disabled: index === 0,
                },
                {
                  action: PROMPT_QUEUE_ACTION.LATER,
                  icon: ArrowDown,
                  label: I18nKey.CHAT_INTERFACE$PROMPT_QUEUE_MOVE_DOWN,
                  disabled: index === prompts.length - 1,
                },
                {
                  action: PROMPT_QUEUE_ACTION.REMOVE,
                  icon: X,
                  label: I18nKey.COMMON$REMOVE,
                  disabled: false,
                },
              ] as const
            ).map(({ action, icon: Icon, label, disabled }) => (
              <button
                key={action}
                type="button"
                aria-label={`${t(label)} · ${index + 1}`}
                title={t(label)}
                disabled={disabled || isUpdating}
                onClick={() => onEdit(prompt.id, action)}
                className="rounded p-1.5 hover:bg-interactive-hover disabled:opacity-40"
              >
                <Icon className="size-4" aria-hidden />
              </button>
            ))}
          </li>
        ))}
      </ol>
    </details>
  );
}
