import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

from test_native import host, frame


class ProgressTests(unittest.TestCase):
    url = "https://careers.oracle.com/en/sites/jobsearch/job/12345"
    report = dict(op="progress", job=hashlib.sha256(url.encode()).hexdigest(),
                  state="verification", detected=4, answered=2, missing=1, invalid=0, pending=1)

    def test_rejects_non_counts_extra_properties_and_unknown_states(self):
        with patch.object(host.mmap, "mmap") as mapping:
            for change in (dict(state="submitted"), dict(state=[]), dict(job="x" * 64),
                           dict(job="0" * 64 + "\n"), dict(answer="example"), dict(pending=-1),
                           dict(invalid=5), dict(missing=True), dict(answered="2"), dict(detected=10001)):
                self.assertFalse(host.Progress().publish(dict(self.report, **change))["ok"])
            mapping.assert_not_called()

    def test_one_mapping_per_port_until_change_or_disconnect(self):
        incoming = io.BytesIO(b"".join(frame(r) for r in [
            self.report, self.report, dict(self.report, job="a" * 64)]))
        outgoing = io.BytesIO()
        with patch.object(host.mmap, "mmap") as mapping, patch.object(host, "codex_draft") as draft:
            host.serve(incoming, outgoing, None)
            draft.assert_not_called()
            self.assertEqual(mapping.call_count, 2)
            self.assertEqual(mapping.return_value.close.call_count, 2)
        outgoing.seek(0)
        for _ in range(3):
            self.assertEqual(host.read_message(outgoing), {"ok": True})

    @unittest.skipUnless(sys.platform == "win32", "Windows session mapping")
    def test_reader_is_scoped_expires_and_disconnects(self):
        helper = Path(__file__).resolve().parents[1] / "tools/workday-agent.ps1"
        def read(url):
            return json.loads(subprocess.check_output(
                ["powershell.exe", "-NoProfile", "-NonInteractive", "-File", str(helper),
                 "-Url", url, "-StatusOnly"], timeout=15))
        progress = host.Progress()
        try:
            self.assertTrue(progress.publish(self.report)["ok"])
            data = read(self.url + "/apply/email")
            self.assertEqual(data["state"], "verification")
            self.assertEqual(data["pending"], 1)
            self.assertEqual(read(self.url + "6")["state"], "no_report")
            with patch.object(host.time, "time_ns", return_value=host.time.time_ns()-121_000_000_000):
                progress.publish(self.report)
            self.assertEqual(read(self.url)["state"], "no_report")
            progress.publish(self.report)
        finally:
            progress.close()
        self.assertEqual(read(self.url)["state"], "no_report")
