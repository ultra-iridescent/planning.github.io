"""
Serveur d'admin local du planning.

Lance-le avec  python serve.py  (ou double-clic sur Ouvrir-admin.bat).
- sert le site sur http://localhost:8081 et ouvre l'admin
- « Enregistrer » écrit agenda.js (version publique) et agenda.local.js (version complète, jamais envoyée)
- « Publier en ligne » enregistre puis envoie sur GitHub (git add / commit / push)

Il n'écoute que sur ton ordinateur (127.0.0.1) : personne d'autre ne peut s'y connecter.
"""
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import time
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = 8081
LOCAL_ORIGIN = re.compile(r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$")
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)  # pas de fenêtre noire sous Windows
GIT = shutil.which("git")
MAX_BODY = 5 * 1024 * 1024


def write_js(name, var, obj, comment):
    path = os.path.join(ROOT, name)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(f"/* {comment} — {time.strftime('%d/%m/%Y %H:%M')} */\n")
        f.write(f"window.{var} = {json.dumps(obj, ensure_ascii=False, indent=1)};\n")
    os.replace(tmp, path)


def git(*args, timeout=60):
    r = subprocess.run([GIT, "-C", ROOT] + list(args), stdin=subprocess.DEVNULL, capture_output=True,
                       text=True, encoding="utf-8", errors="replace", timeout=timeout, creationflags=NO_WINDOW)
    return r.returncode, (r.stdout + r.stderr).strip()


def git_info():
    """Dossier relié à un dépôt GitHub ? Renvoie le dépôt et l'adresse du site, sinon None."""
    if not GIT or not os.path.isdir(os.path.join(ROOT, ".git")):
        return None
    code, url = git("remote", "get-url", "origin")
    m = re.search(r"github\.com[/:]([^/]+)/([^/]+?)(?:\.git)?/?$", url) if code == 0 else None
    if not m:
        return None
    owner, repo = m.groups()
    if repo.lower() == f"{owner.lower()}.github.io":
        site = f"https://{owner.lower()}.github.io/"
    else:
        site = f"https://{owner.lower()}.github.io/{repo}/"
    return {"repo": f"{owner}/{repo}", "site": site}


def publish():
    git("add", "-A")
    code, _ = git("diff", "--cached", "--quiet")
    if code != 0:
        code, out = git("commit", "-m", f"Mise à jour du planning ({time.strftime('%d/%m/%Y %H:%M')})")
        if code != 0:
            raise RuntimeError(out.splitlines()[-1] if out else "échec du commit")
    # la première fois, une fenêtre de connexion GitHub peut s'ouvrir : c'est toi qui te connectes
    code, out = git("push", "origin", "HEAD:main", timeout=900)
    if code != 0:
        raise RuntimeError(out.splitlines()[-1] if out else "échec de l'envoi")
    return git_info()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/ping":
            return self._json(200, {"ok": True, "git": git_info()})
        return super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0]
        origin = self.headers.get("Origin", "")
        if origin and not LOCAL_ORIGIN.match(origin):
            return self._json(403, {"error": "origine refusée"})
        if path not in ("/api/save", "/api/publish"):
            return self._json(404, {"error": "inconnu"})
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_BODY:
            return self._json(400, {"error": "taille invalide"})
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            full, public = body["full"], body["public"]
            if not isinstance(full.get("events"), list) or not isinstance(public.get("events"), list):
                raise ValueError("format invalide")
            write_js("agenda.js", "AGENDA", public, "Planning public — généré par admin.html")
            write_js("agenda.local.js", "AGENDA_LOCAL", full, "Planning complet — reste sur ton PC (ignoré par git)")
        except Exception as e:  # noqa: BLE001
            return self._json(400, {"error": f"enregistrement impossible : {e}"})
        if path == "/api/save":
            return self._json(200, {"ok": True})
        if not git_info():
            return self._json(400, {"error": "ce dossier n'est pas relié à GitHub (voir le README)"})
        try:
            info = publish()
            return self._json(200, {"ok": True, "site": info["site"] if info else ""})
        except Exception as e:  # noqa: BLE001
            return self._json(500, {"error": str(e)})


def main():
    try:
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print(f"Le port {PORT} est déjà utilisé : l'admin est sûrement déjà ouvert.")
        webbrowser.open(f"http://localhost:{PORT}/admin.html")
        return
    url = f"http://localhost:{PORT}/admin.html"
    print(f"Admin du planning : {url}")
    print("Garde cette fenêtre ouverte pendant que tu modifies. Ferme-la pour arrêter.")
    if not GIT:
        print("git introuvable : « Publier en ligne » ne marchera pas (installe Git for Windows).")
    webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    sys.exit(main())
