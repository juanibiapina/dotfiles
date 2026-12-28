#!/usr/bin/env python3
"""Exercise the inbox job gate through its process interface."""

import json
import os
import pathlib
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GATE = ROOT / "agents/jobs/inbox-gate"

STUB_CURL = """#!/usr/bin/env bash
dir="$FAKE_CURL_DIR"
n=0
[ -f "$dir/count" ] && n="$(cat "$dir/count")"
n=$((n + 1))
printf '%s' "$n" > "$dir/count"
printf '%s\\n' "$*" >> "$dir/log"
code=0
[ -f "$dir/exit.$n" ] && code="$(cat "$dir/exit.$n")"
[ -f "$dir/reply.$n" ] && cat "$dir/reply.$n"
if [ "$code" -ne 0 ]; then
  echo "curl: ($code) fake failure" >&2
fi
exit "$code"
"""


def sse(result_text):
    """One Zero MCP streamable HTTP reply whose tool text is result_text."""
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "result": {"isError": False, "content": [{"type": "text", "text": result_text}]},
    }
    return "data: " + json.dumps(payload) + "\n\n"


class InboxGateTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.dir = pathlib.Path(self.temp.name)
        self.home = self.dir / "home"
        (self.home / ".local/state/inbox").mkdir(parents=True)
        (self.home / ".pi/agent").mkdir(parents=True)
        (self.home / ".local/state/inbox/state.json").write_text('{"prompts": []}\n')
        (self.home / ".pi/agent/mcp-auth.json").write_text(json.dumps({
            "mcp__zero|https://zero.juanibiapina.dev/mcp": {"tokens": {"access_token": "tok"}},
        }))
        self.fake = self.dir / "curl"
        self.fake.mkdir()
        bin_dir = self.dir / "bin"
        bin_dir.mkdir()
        stub = bin_dir / "curl"
        stub.write_text(STUB_CURL)
        stub.chmod(0o755)
        self.env = dict(os.environ)
        self.env.update({
            "HOME": str(self.home),
            "PATH": f"{bin_dir}:{os.environ['PATH']}",
            "FAKE_CURL_DIR": str(self.fake),
        })

    def script(self, replies, exits=None):
        """Queue the replies (None for no body) and curl exit codes by call number."""
        exits = exits or {}
        for i, reply in enumerate(replies, 1):
            if reply is not None:
                (self.fake / f"reply.{i}").write_text(reply)
            if i in exits:
                (self.fake / f"exit.{i}").write_text(str(exits[i]))

    def curl_calls(self):
        count = self.fake / "count"
        return int(count.read_text()) if count.exists() else 0

    def gate(self):
        return subprocess.run(["bash", str(GATE)], env=self.env, capture_output=True, text=True)

    def test_work_for_the_agent_exits_zero(self):
        work = json.dumps({"recordings": [{"id": "r1", "transcript": "an idea", "handled": False}]})
        self.script([sse(work), sse('{"prompts": []}')])
        result = self.gate()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.curl_calls(), 2)

    def test_no_work_exits_one(self):
        pending = json.dumps({"recordings": [{"id": "r1", "transcript": "pending", "handled": False}]})
        self.script([sse(pending), sse('{"prompts": []}')])
        result = self.gate()
        self.assertEqual(result.returncode, 1, result.stderr)

    def test_unreachable_host_skips_the_run(self):
        for code in (6, 7, 28):
            with self.subTest(curl_exit=code):
                self.reset()
                self.script([None], exits={1: code})
                result = self.gate()
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertEqual(self.curl_calls(), 1)

    def test_http_error_still_runs_the_agent(self):
        self.script([None], exits={1: 22})
        result = self.gate()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.curl_calls(), 1)

    def test_unreachable_host_on_the_prompts_call_skips_the_run(self):
        work = json.dumps({"recordings": [{"id": "r1", "transcript": "an idea", "handled": False}]})
        self.script([sse(work), None], exits={2: 6})
        result = self.gate()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(self.curl_calls(), 2)

    def reset(self):
        for path in self.fake.iterdir():
            path.unlink()


if __name__ == "__main__":
    unittest.main()
