# OpenHands Ansible deployment

This playbook deploys the current stack to a **Linux** host with Docker. It:

- copies the complete local working tree, including `docker/.env` and untracked
  files, excluding only generated directories (`.git`, `node_modules`,
  `graphify-out`, builds and test output);
- installs Docker/Compose when missing, Git, curl and Node.js 24;
- converts the macOS paths in that file to Linux paths;
- excludes `compose.kingston.yml` (it mounts `/Volumes/KINGSTON`);
- builds the image on the target;
- creates the external volumes required by the Linux overlay;
- starts the Linux compose set and checks `/health` and the BrowserOS MCP.

```bash
cd deploy/ansible
cp inventory.example inventory.ini
# edit inventory.ini and set the host / user / key

ansible-playbook -i inventory.ini openhands.yml \
  -e openhands_env_file=/absolute/path/to/openhands/repo/docker/.env
```

If SSH uses a password, add `-k -K`. If the image is already loaded, add
`-e openhands_build_image=false`.

## Linux defaults

The playbook overrides these values in the copied `.env`:

| Variable | Linux value |
|---|---|
| `PUBLIC_URL` | `http://162.35.111.18:8000` (override with `-e openhands_public_url=...`) |
| `PROJECTS_DIR` | `/opt/openhands/projects` |
| `DOCUMENTS_DIR` | `/opt/openhands/documents` |
| `MEMORY_INBOX_DIR` | `/opt/openhands/documents/Memoria` |
| `PEN_HOST_PROJECTS_DIR` | `/opt/openhands/projects` |
| `PEN_HOST_DOCUMENTS_DIR` | `/opt/openhands/documents` |
| `OPENHANDS_GITHUB_SSH_DIR` | `/opt/openhands/github-ssh` |
| `COMPOSE_FILE` | `compose.yml:compose.flutter-web.yml:compose.local-runtime.yml` |
| `SIM_MCP_URL` | empty (macOS simulator not on the server) |
| `SIM_MCP_EXTRA_PATH_MAP` | empty |
| `SIM_MCP_FLUTTER_BIN` | empty |
| `PEN_MCP_URL` | empty (optional macOS Pen app) |

Override the paths with:

```bash
-e openhands_projects_dir=/srv/openhands/projects \
-e openhands_documents_dir=/srv/openhands/documents \
-e openhands_github_ssh_dir=/srv/openhands/github-ssh \
-e openhands_public_url=https://openhands.example.com
```

The compose set is `compose.yml`, `compose.flutter-web.yml` and
`compose.local-runtime.yml`. `compose.kingston.yml` is deliberately not used on
Linux.

## Requirements on the target

- Debian/Ubuntu with `apt`
- Docker Engine and Compose v2
- SSH access to the target. The playbook no longer needs a Git checkout on the
  server; it uploads the local working tree.
- Node.js 24 for `scripts/docker-build.mjs` (or set
  `openhands_build_image=false` after loading the image separately)

The `.env` is copied with mode `0600`. Put secrets only in that file; never
commit it. The playbook creates `/opt/openhands/github-ssh/gitconfig`; add the
server's GitHub SSH key separately if the container must push to GitHub.

## BrowserOS on Linux

BrowserOS runs headless inside the image. Linux hosts without GPU/DBus can still
run it, but if the MCP endpoint does not answer, the playbook prints a warning
instead of failing the deployment. `browser-senior` then falls back to the
built-in browser tools.
