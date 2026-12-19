"""Synthetic fixtures only. Run with python -B -m unittest -v."""
import contextlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import gitsprawl as gs


class Layout(unittest.TestCase):
    def test_district_counts_deduplicate_paths_and_ignore_folded(self):
        changes = [(f"d{i}/a".encode(), 1) for i in range(10)] + [(b"d0/b", 2)]
        frame = gs.city([(1, changes)], "x")["frames"][0]
        self.assertEqual(frame[5], [1] * 8 + [0])
        self.assertEqual(len(frame[4]), 28)

    def test_district_counts_survive_compression_and_empty_commits(self):
        rows = [(i, [(b"x/a", 0), (b"x/b", 5)] if i % 2 else []) for i in range(1001)]
        frames = gs.city(rows, "x")["frames"]
        self.assertEqual(sum(f[5][0] for f in frames), 500)
        self.assertEqual(frames[0][5], [1])

    def test_two_folders_shared_commit_counts_once(self):
        changes = [(b"a/x", 3), (b"b/y", 2), (b"a/z", 4), (b"b/q", 7)]
        report = gs.city([(10, changes), (20, changes), (30, [(b"a/x", 0)])], "Test")
        self.assertEqual([frame[4] for frame in report["frames"]], [[[0, 1, 1]], [[0, 1, 1]], []])
        self.assertEqual(report["frames"][-1][1:3], [3, 4])

    def test_grouped_paths_keep_totals(self):
        changes = [(f"dir{i}/item{n}".encode(), n) for i in range(15) for n in range(13)]
        report = gs.city([(1, changes)], "Test")
        self.assertEqual(len(report["zones"]), 9)
        self.assertEqual(report["zones"][-1][0], "Other folders")
        frame = report["frames"][0]
        self.assertEqual(len(frame[3]), 81)
        self.assertEqual(sum(touches for _, touches, _ in frame[3]), 195)
        self.assertEqual(sum(churn for _, _, churn in frame[3]), sum(range(13))*15)
        self.assertTrue(report["folded"])
        self.assertEqual(len(frame[4]), 28)
        self.assertTrue(all(8 not in pair[:2] for pair in frame[4]))

    def test_compression_preserves_commit_boundaries(self):
        changes = [(i, [(b"a/x" if i % 2 else b"b/y", 1)]) for i in range(1001)]
        result = gs.city(changes, "Test")
        frames = result["frames"]
        self.assertLessEqual(len(frames), 480)
        self.assertEqual(frames[-1][1:3], [1001, 2])
        self.assertTrue(all(f[4] == [] for f in frames))
        self.assertEqual(sum(row[2] for f in frames for row in f[3]), 1001)

    def test_default_labels_and_html_isolation(self):
        path = b"private-team/person@example.test"
        changes = [(1690000000, [(path, 4)])]
        hidden = gs.render(gs.city(changes, "Test"))
        self.assertNotIn("private-team", hidden)
        self.assertNotIn("person@example.test", hidden)
        self.assertNotIn(' src="https:', hidden)
        payload = "</script><script>alert(41201)</script>"
        named = gs.render(gs.city(changes, payload, True))
        self.assertNotIn(payload, named)
        raw = named.split('<script id="history" type="application/json">')[1].split("</script>")[0]
        self.assertEqual(json.loads(raw)["title"], payload)
        self.assertEqual(json.loads(raw)["zones"][0][1][0], path.decode())

    def test_no_file_changes(self):
        with self.assertRaisesRegex(ValueError, "No file changes"):
            gs.city([(1, [])], "Test")

    def test_utc_and_no_future_edges(self):
        pair = [(b"alpha/x", 7), (b"beta/x", 6)]
        result = gs.city([(86399, pair), (86400, pair)], "Test")
        first, second = result["frames"]
        self.assertEqual(first[0], "1970-01-01")
        self.assertEqual(second[0], "1970-01-02")
        self.assertEqual(first[4], [[0, 1, 1]])
        self.assertEqual(result["zones"][0][1], ["File 01.01"])


class LocalGit(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.name", "Synthetic Developer")
        self.git("config", "user.email", "nobody@example.invalid")
        self.git("config", "commit.gpgsign", "false")
        self.git("config", "core.autocrlf", "false")

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.path), *args], check=True,
                              capture_output=True).stdout

    def commit(self, message):
        self.git("add", "--all")
        self.git("commit", "--allow-empty", "-qm", message)

    def test_missing_head(self):
        with self.assertRaisesRegex(ValueError, "HEAD"):
            gs.history(self.path, 4)

    def test_merge_is_excluded_both_parent_histories_remain(self):
        self.commit("base")
        self.git("checkout", "-qb", "topic")
        (self.path / "a").write_bytes(b"one\n")
        self.commit("topic change")
        self.git("checkout", "-q", "main")
        (self.path / "b").write_bytes(b"two\n")
        self.commit("main change")
        self.git("merge", "-q", "--no-ff", "topic", "-m", "merge")
        records = gs.history(self.path, 10)
        self.assertEqual(len(records), 3)
        self.assertEqual(sorted(p for _, changes in records for p in changes), [(b"a", 1), (b"b", 1)])

    def test_empty_commit_binary_unicode_and_deletion(self):
        file = self.path / "name with spaces 測試.txt"
        file.write_bytes(b"first\nsecond\n")
        self.commit("message stays local")
        self.commit("empty")
        file.unlink()
        (self.path / "binary").write_bytes(b"\0abc")
        self.commit("remove")
        logs = gs.history(self.path, 10)
        self.assertEqual(len(logs), 3)
        self.assertEqual(logs[0][1], [(file.name.encode(), 2)])
        self.assertEqual(logs[1][1], [])
        self.assertEqual(dict(logs[2][1]), {b"binary": 0, file.name.encode(): 2})
        self.assertEqual(len(gs.history(self.path, 1)), 1)

    def test_local_cli_private_by_default_and_no_overwrite(self):
        (self.path / "unpublished-source.txt").write_bytes(b"do not export this line\n")
        self.commit("unpublished message")
        target = self.path / "art.html"
        args = [str(self.path), "-o", str(target)]
        before = self.git("rev-parse", "HEAD")
        with contextlib.redirect_stdout(io.StringIO()):
            gs.main(args)
        first = target.read_bytes()
        for value in [b"unpublished", b"Synthetic Developer", b"nobody@example.invalid",
                      b"do not export this line", before.strip()]:
            self.assertNotIn(value, first)
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            gs.main(args + ["--names"])
        self.assertEqual(target.read_bytes(), first)
        self.assertEqual(self.git("rev-parse", "HEAD"), before)


if __name__ == "__main__":
    unittest.main()
