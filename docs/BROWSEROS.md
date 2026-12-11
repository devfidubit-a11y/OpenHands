# BrowserOS neo in the container

The `agent-canvas` image installs the BrowserOS neo Linux package from
<https://github.com/browseros-ai/BrowserOS> and runs it headless as the
`openhands` user. It is part of the image, not a host-only desktop app.

## Runtime

- Package: `BrowserOS_neo_v0.52.1.1_<arch>.deb`
- Browser: `/usr/bin/browserclaw`
- MCP endpoint: `http://127.0.0.1:9210/mcp`
- Profile: `${STATE_DIR}/browseros-profile` (persisted in the OpenHands state volume)
- Log: `${STATE_DIR}/browseros.log`
- Supervisor: `docker/entrypoint.sh` restarts BrowserOS and clears stale
  `SingletonLock` files after a crash or container recreate.

The entrypoint exports `BROWSEROS_MCP_URL` and `register-dev-mcps.mjs`
registers the `browseros-neo` MCP server for every agent after the endpoint is
ready. In OpenHands the tools are prefixed, for example
`browseros-neo_tabs`, `browseros-neo_snapshot`, `browseros-neo_act` and
`browseros-neo_run`.

## Agents

- Profile: `minimax-m4-browser-senior`
- Subagent: `browser-senior` (`model: minimax-m4`)
- Skill: `browseros-neo` (BrowserOS also installs its own copy at startup)

Prefer BrowserOS for browser, visual or multi-step web work. The embedded
container profile is fresh, so it is not signed into the user's accounts; use
a host BrowserOS endpoint for tasks that need the real sessions. The built-in
`browser_*` tools remain the fallback for unauthenticated, non-destructive
checks if BrowserOS is unavailable.

## Configuration

Leave BrowserOS enabled by default. To disable it:

```env
BROWSEROS_ENABLED=false
```

To use a BrowserOS instance on another host instead of the embedded one:

```env
BROWSEROS_MCP_URL=http://host.docker.internal:9200/mcp
```

The embedded profile is fresh inside the container; import cookies/logins
through BrowserOS or use a host BrowserOS endpoint when the user's signed-in
profile is required.

## Build

`docker/Dockerfile` downloads the architecture-specific package at build time.
`BROWSEROS_VERSION` is a build arg so the pinned release can be advanced
independently of the Canvas release.
