import React from "react";
import { Loader2, Search, X } from "lucide-react";

import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { useNavigation } from "#/context/navigation-context";
import { useConversationSearch } from "#/hooks/query/use-conversation-search";

interface ConversationSearchModalProps {
  onClose: () => void;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return <>{text}</>;
  const lower = text.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let at = lower.indexOf(normalized);
  while (at >= 0) {
    if (at > cursor) parts.push(text.slice(cursor, at));
    parts.push(
      <mark
        key={`${at}-${cursor}`}
        className="rounded bg-amber-400/25 px-0.5 text-inherit"
      >
        {text.slice(at, at + normalized.length)}
      </mark>,
    );
    cursor = at + normalized.length;
    at = lower.indexOf(normalized, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ConversationSearchModal({
  onClose,
}: ConversationSearchModalProps) {
  const { navigate } = useNavigation();
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const { data, isFetching, isError } = useConversationSearch(query);

  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const results = data?.results ?? [];
  const hasQuery = query.trim().length >= 2;

  return (
    <ModalBackdrop onClose={onClose} aria-label="Buscar conversaciones">
      <div
        data-testid="conversation-search-modal"
        className="flex max-h-[80vh] w-[42rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-base-secondary shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <Search className="size-4 shrink-0 text-tertiary-alt" aria-hidden />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar conversaciones por título o mensaje…"
            aria-label="Buscar conversaciones por título o mensaje"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-contrast outline-none placeholder:text-tertiary-alt"
          />
          {isFetching && hasQuery ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-tertiary-alt" />
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar búsqueda"
            className="rounded-md p-1 text-tertiary-alt transition-colors hover:bg-surface hover:text-contrast focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="custom-scrollbar-always min-h-0 overflow-y-auto">
          {!hasQuery ? (
            <div className="px-4 py-8 text-center text-sm text-tertiary-alt">
              Escribe al menos dos caracteres. Busca en títulos, mensajes,
              respuestas y comandos de conversaciones activas y archivadas.
            </div>
          ) : isError ? (
            <div className="px-4 py-8 text-center text-sm text-red-400">
              No se pudo completar la búsqueda. Revisa la conexión con el Agent
              Server.
            </div>
          ) : isFetching && results.length === 0 ? (
            <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-tertiary-alt">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Buscando en conversaciones…
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-tertiary-alt">
              No hay conversaciones que coincidan con “{query.trim()}”.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {results.map((hit) => (
                <button
                  key={hit.conversation.id}
                  type="button"
                  data-testid={`conversation-search-result-${hit.conversation.id}`}
                  onClick={() => {
                    navigate(`/conversations/${hit.conversation.id}`);
                    onClose();
                  }}
                  className="block w-full px-4 py-3 text-left transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-medium text-contrast">
                      <Highlight
                        text={
                          hit.conversation.title || "Conversación sin título"
                        }
                        query={query}
                      />
                    </span>
                    <span className="shrink-0 text-2xs text-tertiary-alt">
                      {formatDate(hit.conversation.updated_at)}
                    </span>
                  </div>
                  {hit.titleMatch && hit.snippets.length === 0 ? (
                    <p className="mt-1 text-xs text-tertiary-alt">
                      Coincidencia en el título
                    </p>
                  ) : null}
                  {hit.snippets.map((snippet) => (
                    <p
                      key={snippet.eventId || snippet.text}
                      className="mt-1 line-clamp-2 text-xs leading-5 text-muted"
                    >
                      <Highlight text={snippet.text} query={query} />
                    </p>
                  ))}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2 text-2xs text-tertiary-alt">
          <span>
            {hasQuery && data
              ? `${data.results.length} resultado(s) · ${data.scanned} conversaciones revisadas`
              : "Búsqueda local y archivada"}
          </span>
          {data?.truncated ? (
            <span className="text-amber-400">
              Se revisaron las primeras {data.scanned}; acota la búsqueda para
              ver más.
            </span>
          ) : null}
        </div>
      </div>
    </ModalBackdrop>
  );
}
