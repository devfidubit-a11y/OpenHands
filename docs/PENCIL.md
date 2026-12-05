# pen.dev (Pencil) for the agents

Agents in Docker can read and edit pen.dev designs (`.pen` files) through the
Pen app's MCP server. The frontend and UX experts use it (`pencil-design`
skill, `/design` in Telegram, and the `frontend` and `ux` experts of
`/consejo`).

```
agent (OpenHands or ACP) ─▶ agent server MCP "pencil"
   ─▶ http://host.docker.internal:8931/mcp  (scripts/pen-mcp-gateway.mjs, on the Mac)
   ─▶ Pen MCP binary (stdio, one per session) ─▶ Pen app
```

The Pen MCP server is a macOS binary that talks to the running Pen app, so it
can't run in the Linux container. The gateway runs on the Mac, starts one
MCP server per agent session, and exposes it as MCP Streamable HTTP. It has
no dependencies, listens on `127.0.0.1` only (Docker Desktop still reaches it
through `host.docker.internal`), and requires a bearer token.

## Setup

1. In `docker/.env`:

   ```
   PEN_MCP_URL=http://host.docker.internal:8931/mcp
   PEN_MCP_TOKEN=<openssl rand -hex 24>
   PEN_HOST_DOCUMENTS_DIR=/Users/<you>/Documents
   PEN_HOST_PROJECTS_DIR=/Users/<you>/OpenHands/projects
   ```

   The two `PEN_HOST_*` paths let agents translate `/documents/...` and
   `/projects/...` to the host paths the Pen app needs.

2. On the Mac, install the gateway as a LaunchAgent (starts at login,
   restarts on failure, log in `~/Library/Logs/pen-mcp-gateway.log`):

   ```bash
   scripts/install-pen-mcp-gateway.sh
   ```

   `scripts/install-pen-mcp-gateway.sh uninstall` removes it.

3. Recreate the container. On start it registers the `pencil` MCP server for
   all agents (once; after that, manage it in Agent Canvas settings).

Keep the Pen app open while agents use it. If it's closed, the tools fail and
agents report it and carry on without Pencil.

The gateway stops idle Pencil subprocesses after an hour and starts a new one
when the conversation uses Pencil again. This preserves the conversation's
HTTP session across idle periods. A full gateway restart requires OpenHands to
establish a new MCP connection. If an existing conversation reports `Session
not found` after a gateway update, restart the local Canvas service and reopen
the same conversation from history.

## Use

```
/dir /documents/dracma-web
/design implementa la pantalla Checkout de designs/app.pen con los tokens de Tailwind
/consejo ux, frontend, producto: mejorar el onboarding
```

Talk to pen.dev in plain language with `/pen …`, or start a message with
"pen," (or say "en pen …"):

- Photos: "pen, toma una foto de la pantalla wallet únicamente" posts only
  the best match; "pen wallet" posts up to 4 matches; "pen" alone posts the
  frames visible on the canvas; "pen lista" lists every screen. No agent is
  involved: the bridge exports the frames as PNG into `Documents/.pen-shots/`,
  posts them, and deletes the files.
- Changes: "pen, arregla el header de wallet, el logo está desalineado" goes
  to the chat's design agent `@pen`. It edits the open document live (no
  save unless you ask), and when it finishes the bridge posts photos of the
  frames it changed.

Agents never read `.pen` files as text (they are encrypted), and they ask
before saving changes to an existing design file.
