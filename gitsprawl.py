"""Render committed Git activity as a self-contained, offline city."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
from itertools import combinations
import os
from pathlib import Path
import subprocess
import sys


MARKER = '<script id="history" type="application/json">null</script>'


def history(repo, limit):
    """Parse NUL-delimited records so whitespace in filenames stays literal."""
    cmd = ["git", "--no-pager", "--no-lazy-fetch", "-C", str(repo),
           "-c", "core.quotepath=false", "log", "--no-ext-diff",
           "--no-textconv", "--no-renames", "--no-merges", "--numstat", "-z",
           "--no-notes", "--no-show-signature", "--no-color", "--format=%x00%ct",
           f"--max-count={limit}", "HEAD", "--"]
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            env={**os.environ, "GIT_TERMINAL_PROMPT": "0"}, check=False)
    if result.returncode:
        raise ValueError("Cannot read local history. Check your Git version and that HEAD and its objects exist.")
    commits = []
    fields = iter(result.stdout.split(b"\0"))
    for field in fields:
        if not field:
            stamp = next(fields, b"")
            if not stamp:
                continue
            commits.append((int(stamp), []))
        else:
            added, deleted, path = field.lstrip(b"\n").split(b"\t", 2)
            churn = 0 if added == b"-" else int(added) + int(deleted)
            commits[-1][1].append((path, churn))
    if not commits:
        raise ValueError("No non-merge commits in this checkout.")
    return sorted(reversed(commits), key=lambda c: c[0])


def group(path):
    return path.split(b"/", 1)[0] if b"/" in path else b""


def text(raw):
    return "".join(x if x.isprintable() else "?" for x in raw.decode("utf8", "replace"))[:96]


def city(commits, title, names=False):
    """Assign fixed lots once. Fold the long tail into clearly marked totals."""
    hits = Counter(path for _, changes in commits for path, _ in changes)
    if not hits:
        raise ValueError("No file changes in this range. Increase --limit.")
    scores = Counter()
    for path, count in hits.items():
        scores[group(path)] += count
    order = sorted(scores, key=lambda k: (-scores[k], k))
    districts = order if len(order) <= 9 else order[:8] + [None]
    zones, lots = [], {}
    groups = defaultdict(list)
    for path in hits:
        key = group(path)
        groups[key if key in districts else None].append(path)
    for i, key in enumerate(districts):
        label = "Other folders" if key is None else (
            (text(key) or "(root)") if names else f"District {i + 1:02d}")
        paths = sorted(groups[key], key=lambda p: (-hits[p], p))
        bundles = [[path] for path in paths[:9]]
        if len(paths) > 9:
            bundles[-1] = paths[8:]
        towers = []
        for j, bundle in enumerate(bundles):
            for p in bundle:
                lots[p] = 9 * i + j
            lot = (text(bundle[0]) if names else f"File {i + 1:02d}.{j + 1:02d}")
            towers.append(lot if len(bundle) == 1 else f"{len(bundle):,} grouped paths")
        zones.append([label, towers])
    # A frame ends on a commit boundary. Preserve exact sums even when compressed.
    frames = []
    step = (len(commits) + 479) // 480
    seen = set()
    for start in range(0, len(commits), step):
        changed = defaultdict(lambda: [0, 0])
        links = Counter()
        active = [0] * len(districts)
        block = commits[start:start + step]
        for stamp, changes in block:
            touched = sorted({lots[path] // 9 for path, _ in changes
                              if districts[lots[path] // 9] is not None})
            links.update(combinations(touched, 2))
            for district in touched:
                active[district] += 1
            for path, lines in changes:
                seen.add(path)
                row = changed[lots[path]]
                row[0] += 1
                row[1] += lines
        date = datetime.fromtimestamp(stamp, timezone.utc).date().isoformat()
        frames.append([date, start + len(block), len(seen),
                       [[i, *changed[i]] for i in sorted(changed)],
                       [[i, j, count] for (i, j), count in sorted(links.items())], active])
    return dict(title=title, named=names, zones=zones, frames=frames, folded=None in districts)


def render(data):
    base = Path(__file__).with_name("index.html").read_text(encoding="utf-8")
    if base.count(MARKER) != 1:
        raise ValueError("Template marker missing. Keep the original index.html beside this script.")
    payload = json.dumps(data, ensure_ascii=True, separators=(",", ":")).replace("<", r"\u003c")
    return base.replace(MARKER, MARKER.replace(">null<", f">{payload}<"))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path, nargs="?", default=Path("."))
    parser.add_argument("--limit", type=int, default=1500, help="most recent non-merge commits (default 1500)")
    parser.add_argument("--names", action="store_true", help="embed relative paths and repository name")
    parser.add_argument("-o", "--output", type=Path, default=Path("skyline.html"))
    args = parser.parse_args(argv)
    if not 1 <= args.limit <= 10000:
        parser.error("--limit must be between 1 and 10000")
    if args.output.suffix.lower() != ".html":
        parser.error("use an .html output filename")
    try:
        records = history(args.repo, args.limit)
        title = args.repo.resolve().name if args.names else "Local repository"
        output = render(city(records, title, args.names))
        with args.output.open("x", encoding="utf-8", newline="\n") as stream:
            stream.write(output)
    except FileExistsError:
        parser.error("Output exists. Choose a new filename with -o.")
    except (ValueError, OSError, OverflowError) as exc:
        parser.error(str(exc))
    print(f"{len(records)} commits | {args.output} | {'names included' if args.names else 'names hidden'}")


if __name__ == "__main__":
    main()
