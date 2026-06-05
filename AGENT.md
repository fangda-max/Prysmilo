# AGENT.md

## Project Shape

`Prysmilo` is a FastAPI + static Next.js workspace for third-party OpenAI-compatible image APIs.

It intentionally keeps only the local web app, local API routes, image management, logging, settings, user keys, backups, and switchable OpenAI-compatible upstream providers.

Retained capabilities:

- `/v1/models`
- `/v1/images/generations`
- `/v1/images/edits`
- `/v1/chat/completions`
- `/v1/responses`
- `/api/image-tasks/*`
- `/api/images/*`
- `/api/logs/*`
- `/api/settings`
- `/api/upstreams`
- `/api/auth/users`

## Local Commands

```powershell
cd D:\AI\image2Ultra
uv run uvicorn main:app --host 127.0.0.1 --port 8001
```

```powershell
cd D:\AI\image2Ultra
uv run python -m compileall api services
```

```powershell
cd D:\AI\image2Ultra\web
bun run build
```

After frontend changes, copy the static export:

```powershell
cd D:\AI\image2Ultra
if (Test-Path web_dist) { Remove-Item -Recurse -Force web_dist }
New-Item -ItemType Directory -Force web_dist | Out-Null
Copy-Item -Recurse -Force web/out/* web_dist/
```

## Configuration

Admin login uses `auth-key` in `config.json` or `PRYSMILO_AUTH_KEY`.

Upstreams are stored in `config.json`:

```json
{
  "active_upstream_id": "default",
  "upstreams": [
    {
      "id": "default",
      "name": "Default",
      "base_url": "https://example.com/v1",
      "api_key": "sk-...",
      "default_image_model": "gpt-image-2",
      "default_text_model": "",
      "enabled": true
    }
  ]
}
```

Legacy `upstream_base_url` and `upstream_api_key` are migrated into the upstream list on startup.

Use `X-Upstream-Id` for one-off upstream selection on OpenAI-compatible `/v1/*` requests. Page image tasks pass `upstream_id` in the task body/form.
