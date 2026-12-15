"""Publica o artefato estático do GitHub Actions usando a API do projeto."""

import json
import os
import time
from hashlib import sha1
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

TEAM = os.environ["VERCEL_ORG_ID"]
PROJECT = os.environ["VERCEL_PROJECT_ID"]
TOKEN = os.environ["VERCEL_TOKEN"].strip()


def api(path, payload=None, digest=None):
    headers = {"Authorization": f"Bearer {TOKEN}"}
    if digest:
        headers.update({"Content-Type": "application/octet-stream", "x-vercel-digest": digest})
    elif payload is not None:
        headers["Content-Type"] = "application/json"
        payload = json.dumps(payload).encode()
    request = Request(f"https://api.vercel.com/{path}?teamId={TEAM}", data=payload, headers=headers)
    try:
        with urlopen(request, timeout=60) as response:
            return json.loads(response.read() or b"{}")
    except HTTPError as error:
        code = json.loads(error.read()).get("error", {}).get("code")
        raise SystemExit(f"Vercel {path}: HTTP {error.code} ({code})") from None


def main():
    if not TOKEN:
        raise SystemExit("Configure VERCEL_TOKEN ou VERCEL no ambiente vercel-rattata.")
    project = api(f"v9/projects/{PROJECT}")
    if project["id"] != PROJECT or project["accountId"] != TEAM or project["name"] != "trajetoria-unb":
        raise SystemExit("Projeto de publicação inesperado.")
    root = Path(os.environ["RUNNER_TEMP"]) / "site"
    if not (root / "public/index.html").is_file():
        raise SystemExit("Artefato do site ausente.")
    config = json.loads(Path("vercel.json").read_text())
    config.update(buildCommand="", installCommand="", outputDirectory="public")
    (root / "vercel.json").write_text(json.dumps(config))
    files = []
    for path in sorted(root.rglob("*")):
        if path.is_file():
            data = path.read_bytes()
            digest = sha1(data).hexdigest()
            api("v2/files", data, digest)
            files.append({"file": path.relative_to(root).as_posix(), "size": len(data), "sha": digest})
    deployment = api(
        "v13/deployments",
        {
            "name": project["name"],
            "project": PROJECT,
            "target": "production",
            "files": files,
            "meta": {"gitCommitSha": os.environ["GITHUB_SHA"]},
        },
    )
    print(f"https://{deployment['url']}", flush=True)
    for _ in range(60):
        status = api(f"v13/deployments/{deployment['id']}")["readyState"]
        if status == "READY":
            return
        if status in ("ERROR", "CANCELED"):
            raise SystemExit(f"Publicação interrompida: {status}")
        time.sleep(5)
    raise SystemExit("Tempo limite de publicação excedido.")


if __name__ == "__main__":
    main()
