import importlib.util
import io
import json
import os
from pathlib import Path
import struct
import subprocess
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location(
    "native_host", Path(__file__).resolve().parents[1] / "native" / "host.py"
)
host = importlib.util.module_from_spec(spec)
spec.loader.exec_module(host)


def frame(message):
    payload = json.dumps(message).encode("utf-8")
    return struct.pack("<I", len(payload)) + payload


def result(status=0, output=b"", stderr=b""):
    return subprocess.CompletedProcess([], status, output, stderr)


class NativeHostTests(unittest.TestCase):
    def test_framing_status_and_sequential_requests(self):
        incoming = io.BytesIO(frame({"op": "status"}) + frame({"op": "other"}))
        outgoing = io.BytesIO()
        with patch.object(host.shutil, "which", return_value=None):
            host.serve(incoming, outgoing, "codex.exe")
        outgoing.seek(0)
        self.assertEqual(host.read_message(outgoing), {"ok": True, "codex": True, "agy": False})
        self.assertFalse(host.read_message(outgoing)["ok"])
        with self.assertRaises(EOFError):
            host.read_message(outgoing)

    def test_status_can_report_each_cli_missing_independently(self):
        with patch.object(host.shutil, "which", return_value="agy.exe"):
            self.assertEqual(host.handle({"op": "status"}, None), {"ok": True, "codex": False, "agy": True})
        with patch.object(host, "codex_draft") as draft:
            self.assertFalse(host.handle({"op": "draft", "provider": "codex", "prompt": "Example"}, None)["ok"])
            draft.assert_not_called()

    def test_malformed_frames_close_connection_with_generic_error(self):
        for payload in (b"x", struct.pack("<I", host.MAX_FRAME + 1), b"\x03\0\0\0x", b"\x01\0\0\0\xff"):
            with self.subTest(payload=payload):
                outgoing = io.BytesIO()
                host.serve(io.BytesIO(payload), outgoing, None)
                outgoing.seek(0)
                self.assertEqual(host.read_message(outgoing), {"ok": False, "error": "Invalid native message"})

    def test_only_accepts_fixed_request_shapes_and_bounded_text(self):
        with patch.object(host, "codex_draft") as draft:
            for request in (
                False, {"op": "status", "command": "run"},
                {"op": "draft", "provider": "openai", "prompt": "sample"},
                {"op": "draft", "provider": "codex", "prompt": "x" * (host.MAX_PROMPT + 1)},
                {"op": "draft", "provider": "codex", "prompt": "bad\udfff"},
                {"op": "draft", "provider": "codex", "prompt": "x", "cwd": "elsewhere"},
                {"op": "draft", "provider": "codex", "prompt": ""},
                {"op": "draft", "provider": "agy", "prompt": "Example"},
            ):
                self.assertFalse(host.handle(request, "codex.exe")["ok"])
            draft.assert_not_called()

    def test_models_are_local_visible_and_support_low_effort(self):
        with host.tempfile.TemporaryDirectory() as home, patch.dict(os.environ, {"CODEX_HOME": home}):
            self.assertEqual(host.model_catalog(), {})
            entry = {"slug": "gpt-test", "visibility": "list", "display_name": "Test",
                     "supported_reasoning_levels": [{"effort": "low"}], "instructions": "omit"}
            rows = [entry, dict(entry, slug="--other"), dict(entry, slug="other", visibility="hide"),
                    dict(entry, slug="slow", supported_reasoning_levels=[{"effort": "high"}])]
            Path(home, "models_cache.json").write_text(json.dumps({"models": rows}))
            self.assertEqual(host.handle({"op": "models"}, "codex.exe"),
                             {"ok": True, "models": {"gpt-test": "Test"}})

    def test_model_is_validated_and_passed_to_cli(self):
        request = {"op": "draft", "provider": "codex", "prompt": "Example"}
        outputs = [result(stderr=b"Logged in using ChatGPT"), result(output=b"{}")]
        with patch.object(host, "model_catalog", return_value={"gpt-test": "Test"}), \
                patch.object(host, "run_cli", side_effect=outputs) as cli:
            for bad in (False, [], "--untrusted", "missing"):
                self.assertFalse(host.handle(dict(request, model=bad), "codex.exe")["ok"])
            cli.assert_not_called()
            self.assertTrue(host.handle(dict(request, model="gpt-test"), "codex.exe")["ok"])
            args = cli.call_args.args[0]
            self.assertEqual(args[args.index("--model") + 1], "gpt-test")

    def test_codex_runs_only_with_chatgpt_login(self):
        fake_output = json.dumps({"drafted": "Sample"}).encode()
        fake_prompt = "Draft a concise response \U0001F44B"
        outcomes = [result(stderr=b"Logged in using ChatGPT"), result(output=fake_output)]
        with patch.object(host, "run_cli", side_effect=outcomes) as cli:
            self.assertEqual(
                host.codex_draft("codex.exe", fake_prompt),
                {"ok": True, "text": fake_output.decode()},
            )
            init, draft = cli.call_args_list
            self.assertEqual(init.args[0][:3], ["codex.exe", "login", "status"])
            self.assertEqual(init.args[1], draft.args[1])
            args, _, timeout, input_bytes = draft.args
            self.assertEqual(timeout, host.DRAFT_TIMEOUT)
            self.assertEqual(input_bytes, fake_prompt.encode())
            self.assertEqual(args[-1], "-")
            self.assertNotIn(fake_prompt, args)
            for flag in (
                "--ephemeral", "--ignore-user-config", "--ignore-rules", "--no-subagents",
                "--no-read-memories", "read-only", "disabled", "shell_tool", "plugins",
                'model_provider="openai"', 'approval_policy="never"',
            ):
                self.assertIn(flag, args)

    def test_api_key_status_and_timeouts_do_not_start_a_draft(self):
        with patch.object(host, "run_cli", return_value=result(output=b"Logged in using an API key")) as cli:
            self.assertFalse(host.codex_draft("codex.exe", "Example")["ok"])
            self.assertEqual(cli.call_args.args[0], ["codex.exe", "login", "status"])
            self.assertEqual(cli.call_count, 1)
        with patch.object(host, "run_cli", side_effect=subprocess.TimeoutExpired([], 1)) as cli:
            self.assertEqual(host.codex_draft("codex.exe", "Example")["error"], "Codex timed out")
            self.assertEqual(cli.call_count, 1)

    def test_cli_environment_excludes_credentials_and_endpoint_overrides(self):
        values = {
            "OPENAI_API_KEY": "removed",
            "OPENAI_BASE_URL": "removed",
            "CODEX_API_KEY": "removed",
            "CHATGPT_TOKEN": "removed",
            "HTTP_PROXY": "removed",
            "USERPROFILE": "present",
        }
        with patch.dict(os.environ, values, clear=True), patch.object(host.subprocess, "run") as spawn:
            host.run_cli(["codex.exe", "exec"], "empty", 5, b"Example")
            options = spawn.call_args.kwargs
            self.assertEqual(options["env"], {"USERPROFILE": "present", "RUST_LOG": "off"})
            self.assertFalse(options["shell"])
            self.assertEqual(options["stderr"], subprocess.DEVNULL)



class CareerEvidenceTests(unittest.TestCase):
    def test_interest_is_distinct_from_past_experience(self):
        import hashlib
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            seed = root / 'Stable Autofill/extension/seed.json'
            seed.parent.mkdir(parents=True)
            line = '- I enjoy building tools.'
            item = dict(id='I1', title='Motivation', kind='interest', general=True,
                        digest=hashlib.sha256(line.encode()).hexdigest())
            seed.write_text(json.dumps(dict(careerIndex=[item])), encoding='utf8')
            (root / 'career.md').write_text(line + '\nPrivate note', encoding='utf8')
            self.assertEqual(host.career_passages(root)['stories'], [
                dict(id='I1', title='Motivation', kind='interest', general=True, text=line[2:])])

    def test_clean_install_does_not_read_career_files(self):
        with patch.object(host.Path, "is_file", return_value=False), patch.object(host, "career_passages") as read:
            self.assertFalse(host.handle({"op": "career"}, None)["ok"])
            read.assert_not_called()

    def test_only_reviewed_lines_and_no_path_arguments(self):
        import hashlib
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            seed = root / 'Stable Autofill/extension/seed.json'
            seed.parent.mkdir(parents=True)
            approved = 'I made a small tool.'
            item = dict(id='S1', title='Project', digest=hashlib.sha256(approved.encode()).hexdigest())
            seed.write_text(json.dumps(dict(careerIndex=[item])), encoding='utf8')
            career = root / 'career.md'
            career.write_text(approved + '\nUnrelated private detail', encoding='utf8')
            self.assertEqual(host.career_passages(root)['stories'], [dict(id='S1', title='Project', text=approved)])
            career.write_text(approved + ' Edited', encoding='utf8')
            self.assertEqual(host.career_passages(root)['stories'], [])
            self.assertFalse(host.handle({'op':'career','path':str(career)}, None)['ok'])


class ContextTests(unittest.TestCase):
    def test_context_expires_and_rejects_more_fields(self):
        now = int(host.time.time() * 1000)
        with patch.object(host.sys, 'platform', 'win32'), patch.object(host.mmap, 'mmap') as mapping:
            def read(**changes):
                data = dict(created=now, source='LinkedIn', detail='Public role')
                data.update(changes)
                mapping.return_value.__enter__.return_value.__getitem__.return_value = json.dumps(data).encode()
                return host.handle(dict(op='context', job='a'*64), None)['ok']
            self.assertTrue(read())
            self.assertFalse(read(created=now-130000))
            self.assertFalse(read(source='Referral'))
            self.assertFalse(read(detail='a'*1801))
            self.assertFalse(read(extra=True))


if __name__ == "__main__":
    unittest.main()
