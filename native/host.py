"""Chrome native messaging for optional drafts and ephemeral application progress."""
import json
import mmap
import time
import os
import re
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile


MAX_FRAME = 160_000
MAX_PROMPT = 22_000
MAX_RESULT = 100_000
STARTUP_TIMEOUT = 12
DRAFT_TIMEOUT = 120
ORIGIN = "chrome-extension://napmehfafbmbdpeegmificagapblceal/"
DISABLED_FEATURES = ("shell_tool", "unified_exec", "apps", "plugins", "hooks", "memories")
SAFE_ENVIRONMENT = frozenset({
    "ALLUSERSPROFILE", "APPDATA", "CODEX_HOME", "COMSPEC", "HOMEDRIVE", "HOMEPATH",
    "LOCALAPPDATA", "LOGONSERVER", "NUMBER_OF_PROCESSORS", "OS", "PATH", "PATHEXT",
    "PROCESSOR_ARCHITECTURE", "PROCESSOR_IDENTIFIER", "PROGRAMDATA", "PROGRAMFILES",
    "PROGRAMFILES(X86)", "SYSTEMDRIVE", "SYSTEMROOT", "TEMP", "TMP", "USERNAME",
    "USERPROFILE", "WINDIR",
})


def failure(message):
    return {"ok": False, "error": message}


def read_message(stream):
    header = stream.read(4)
    if not header:
        raise EOFError
    if len(header) != 4:
        raise ValueError("Invalid native message header")
    size, = struct.unpack("<I", header)
    if not 0 < size <= MAX_FRAME:
        raise ValueError("Native message exceeds the size limit")
    body = stream.read(size)
    if len(body) != size:
        raise ValueError("Incomplete native message")
    return json.loads(body.decode("utf-8"))


def write_message(stream, result):
    body = json.dumps(result, ensure_ascii=True, separators=(",", ":")).encode("ascii")
    if len(body) > 900_000:
        body = b'{"ok":false,"error":"Draft exceeds the response size limit"}'
    stream.write(struct.pack("<I", len(body)) + body)
    stream.flush()


def run_cli(arguments, cwd, timeout, prompt=b"", capture_status=False):
    env = {key: value for key, value in os.environ.items() if key.upper() in SAFE_ENVIRONMENT}
    env["RUST_LOG"] = "off"
    return subprocess.run(
        arguments, input=prompt, cwd=cwd, timeout=timeout, env=env,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE if capture_status else subprocess.DEVNULL,
        shell=False, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        check=False,
    )


def model_catalog():
    """Use the signed-in CLI's local list. Never return account or model instructions."""
    try:
        home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
        with (home / "models_cache.json").open(encoding="utf-8") as source:
            rows = json.load(source)["models"]
        return {row["slug"]: str(row.get("display_name") or row["slug"])[:60]
                for row in rows if isinstance(row, dict) and row.get("visibility") == "list"
                and isinstance(row.get("slug"), str)
                and re.fullmatch(r"[a-z0-9][a-z0-9_.-]{0,79}", row["slug"])
                and any(isinstance(level, dict) and level.get("effort") == "low"
                        for level in row.get("supported_reasoning_levels", []))}
    except (ValueError, TypeError, KeyError, OSError):
        return {}


def codex_draft(executable, prompt, model=""):
    protections = [
        "--config", 'model_provider="openai"',
        "--config", 'approval_policy="never"',
        "--config", "mcp_servers={}",
        "--config", "analytics.enabled=false",
        "--config", "feedback.enabled=false",
    ]
    if model:
        protections.extend(["--model", model])
    flags = [flag for feature in DISABLED_FEATURES for flag in ("--disable", feature)]
    try:
        with tempfile.TemporaryDirectory(prefix="stable-autofill-") as directory:
            status = run_cli(
                [executable, "login", "status"],
                directory, STARTUP_TIMEOUT, capture_status=True,
            )
            lines = (status.stdout + b"\n" + status.stderr).lower().splitlines()
            if status.returncode or not any(line.strip() == b"logged in using chatgpt" for line in lines):
                return failure("Sign in to the Codex CLI with your ChatGPT account before drafting")
            reply = run_cli(
                [executable, "exec", "--ephemeral", "--skip-git-repo-check",
                 "--ignore-user-config", "--ignore-rules", "--sandbox", "read-only",
                 "--web-search", "disabled", "--no-subagents", "--no-read-memories",
                 "--effort", "low", "--output-schema", str(Path(__file__).with_name("answers.schema.json")),
                 "--color", "never", *protections, *flags, "-"],
                directory, DRAFT_TIMEOUT, prompt.encode("utf-8"),
            )
    except subprocess.TimeoutExpired:
        return failure("Codex timed out")
    except (OSError, UnicodeError):
        return failure("Codex could not start")
    if reply.returncode:
        return failure("Codex could not draft with the required restrictions")
    if len(reply.stdout) > MAX_RESULT:
        return failure("Draft exceeds the response size limit")
    text = reply.stdout.decode("utf-8", errors="replace").strip()
    return {"ok": True, "text": text} if text else failure("Codex returned an empty draft")


def career_passages(root):
    # Only the installed private build can opt in. No paths or search text
    # supplied by a page, model, or caller are accepted.
    import hashlib
    seed = json.loads((root / "Stable Autofill/extension/seed.json").read_text(encoding="utf8"))
    lines = (root / "career.md").read_text(encoding="utf8").splitlines()
    reviewed = {hashlib.sha256(line.encode()).hexdigest(): line for line in lines if 0 < len(line) <= 1000}
    stories = []
    for item in seed.get("careerIndex", [])[:20]:
        line = reviewed.get(item["digest"])
        if line:
            story = {"id": item["id"], "title": item["title"], "text": line.replace("**", "")}
            if item.get("kind") == "interest":
                story.update(kind="interest", general=item.get("general") is True, text=line.removeprefix("- "))
            stories.append(story)
    return {"ok": True, "stories": stories}


def read_brief(job):
    if not isinstance(job, str) or not re.fullmatch("[0-9a-f]{64}", job) or sys.platform != "win32":
        return failure("No brief")
    try:
        with mmap.mmap(-1, 8192, tagname="Local\\StableAutofill.context1." + job, access=mmap.ACCESS_READ) as data:
            brief = json.loads(data[:].split(b"\0", 1)[0].decode("utf8"))
        if (not isinstance(brief, dict) or set(brief) != {"created", "detail", "source"}
                or type(brief["created"]) != int or not 0 <= time.time()*1000 - brief["created"] <= 120000
                or not isinstance(brief["detail"], str) or len(brief["detail"]) > 1800
                or brief["source"] not in ("", "Company Website", "LinkedIn", "Indeed", "Glassdoor", "Naukri", "X.com")):
            return failure("Invalid brief")
        return {"ok": True, **brief}
    except (ValueError, OSError, OverflowError, TypeError):
        return failure("No brief")


def handle(request, codex_path):
    if not isinstance(request, dict):
        return failure("Invalid request")
    if set(request) == {"op"} and request["op"] == "status":
        return {"ok": True, "codex": bool(codex_path), "agy": bool(shutil.which("agy"))}
    if set(request) == {"op", "job"} and request["op"] == "context":
        return read_brief(request["job"])
    if request == {"op": "career"}:
        try:
            host = Path(__file__).resolve()
            if not host.with_name("career.local.enabled").is_file():
                return failure("Career sources unavailable")
            return career_passages(host.parents[3])
        except (OSError, ValueError, TypeError, KeyError, IndexError):
            return failure("Career sources unavailable")
    if request == {"op": "models"}:
        return {"ok": bool(codex_path), "models": model_catalog() if codex_path else {}}
    if set(request) not in ({"op", "provider", "prompt"}, {"op", "provider", "prompt", "model"}) or request["op"] != "draft":
        return failure("Unsupported request")
    prompt = request["prompt"]
    if (not isinstance(prompt, str) or not prompt.strip() or len(prompt) > MAX_PROMPT
            or "\0" in prompt or any("\ud800" <= character <= "\udfff" for character in prompt)):
        return failure("Draft prompt must be valid text with at most 22,000 characters")
    if request["provider"] == "agy":
        return failure("Antigravity is unavailable for automatic drafts. Use the manual drafting workflow.")
    if request["provider"] != "codex":
        return failure("Unsupported drafting provider")
    if not codex_path:
        return failure("Codex CLI is unavailable. Run the host registration again after installing it.")
    model = request.get("model", "")
    if not isinstance(model, str) or (model and model not in model_catalog()):
        return failure("This model is unavailable. Choose Codex default or another model.")
    return codex_draft(codex_path, prompt, model)


STATES = {"blocked", "challenge", "verification", "sign_in", "running", "needs_review",
          "review", "waiting", "in_progress", "check_answers", "paused"}
COUNTS = ("detected", "answered", "missing", "invalid", "pending")


class Progress:
    """One Windows session-local mapping per active job, owned by the extension port."""
    mapping = None
    job = None

    def close(self):
        if self.mapping is not None:
            self.mapping.close()
            self.mapping = self.job = None

    def publish(self, request):
        if (set(request) != {"op", "job", "state", *COUNTS}
                or not isinstance(request["job"], str)
                or not re.fullmatch("[0-9a-f]{64}", request["job"])
                or not isinstance(request["state"], str) or request["state"] not in STATES
                or any(type(request[k]) is not int or not 0 <= request[k] <= 10000 for k in COUNTS)
                or any(request[k] > request["detected"] for k in COUNTS[1:])):
            return failure("Invalid progress")
        try:
            if self.job != request["job"]:
                self.close()
                self.mapping = mmap.mmap(-1, 128, tagname="Local\\StableAutofill.v1." + request["job"])
                self.job = request["job"]
            # Fixed format, no arbitrary strings. Readers reject partial or expired records.
            stamp = str(time.time_ns() // 1_000_000)
            record = "|".join([stamp, request["state"], *(str(request[k]) for k in COUNTS), stamp])
            self.mapping[:] = record.encode("ascii").ljust(128, b"\0")
            return {"ok": True}
        except (OSError, ValueError, TypeError):
            self.close()
            return failure("Progress unavailable")


def serve(source, sink, codex_path):
    progress = Progress()
    try:
        serve_port(source, sink, codex_path, progress)
    finally:
        progress.close()


def serve_port(source, sink, codex_path, progress):
    while True:
        try:
            request = read_message(source)
        except EOFError:
            return
        except (ValueError, UnicodeError, RecursionError):
            write_message(sink, failure("Invalid native message"))
            return
        if isinstance(request, dict) and request.get("op") == "progress":
            write_message(sink, progress.publish(request))
        else:
            write_message(sink, handle(request, codex_path))


def current_codex(candidate):
    if candidate.is_absolute() and candidate.name.lower() == "codex.exe" and candidate.is_file():
        return str(candidate)
    # Windows Store updates move the bundled CLI. Resolve the signed package
    # only if the path captured during registration no longer exists.
    if sys.platform != "win32":
        return None
    shell = Path(os.environ["SYSTEMROOT"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    try:
        lookup = run_cli([str(shell), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
                          "(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation"],
                         os.environ["SYSTEMROOT"], STARTUP_TIMEOUT)
        folder = Path(lookup.stdout.decode("utf-8").strip())
        exe = folder / "app/resources/codex.exe"
        if not lookup.returncode and folder.is_absolute() and folder.name.startswith("OpenAI.Codex_") and exe.is_file():
            return str(exe)
    except (OSError, UnicodeError, subprocess.TimeoutExpired):
        pass
    return None


def main():
    if len(sys.argv) < 3 or sys.argv[1] != ORIGIN:
        return 1
    candidate = Path(sys.argv[2])
    executable = current_codex(candidate)
    try:
        serve(sys.stdin.buffer, sys.stdout.buffer, executable)
    except BrokenPipeError:
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
