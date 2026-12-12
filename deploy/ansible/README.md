# OpenHands Ansible deployment

This playbook deploys the current stack to a Linux host with Docker. It copies
the existing `docker/.env`, pins the image tag, builds the image on the target,
and starts the four compose files used by this repository.

```bash
cd deploy/ansible
cp inventory.example inventory.ini
# edit inventory.ini and set the host
ansible-playbook -i inventory.ini openhands.yml \
  -e openhands_env_file=/absolute/path/to/openhands/repo/docker/.env
```

Requirements on the target:

- Debian/Ubuntu with `apt`
- Docker Engine and Compose v2
- Git access to the private repository
- Node.js 24 for `scripts/docker-build.mjs` (or set `openhands_build_image=false`
  after loading the image separately)

Important: the current `.env` may contain host paths such as
`/Volumes/KINGSTON` and macOS-specific bind mounts. Review them for the target
server before running the playbook. The `.env` is copied with mode `0600`.
