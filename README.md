# GitSprawl

Turn Git history into a city and see which folders change together.

![CI](https://img.shields.io/github/actions/workflow/status/mohesh1502/GitSprawl/verify.yml?branch=main) ![License](https://img.shields.io/github/license/mohesh1502/GitSprawl) ![Release](https://img.shields.io/github/v/release/mohesh1502/GitSprawl)

[Try the interactive city](https://mohesh1502.github.io/GitSprawl/)

![GitSprawl offline report using synthetic data](preview.png)

## Quickstart

For offline use, download the files and open [index.html](index.html).

1. The demo opens on **web** at the final frame. Keep the timeline at commit 600 for the numbers below. If you already stepped back, focus the timeline and press **End**. Generated reports start with all districts visible.
2. Find the bridge from **web** to **engine**. It represents 112 commits that edited both folders. The comparison below the districts changes with the playhead. A district that has yet to appear shows **Inactive**.
3. Click **What else should I review?** In the sample, `engine` changed in 112 of the 338 commits that touched `web` (33%). It changed in 189 of all 600 commits (32%). That small gap puts a busy bridge in context.
4. Close the review. Select **Step back**, then **Review & save** to compare an earlier frame. **Save notes** and **Review PNG** use the same commit range, caution for small samples and checklist. The image adds the city above the list. Both files contain counts and dates, plus folder names when enabled.
5. Save a 2400 × 1560 PNG poster or a ten-second WebM replay in a compatible browser.

[View the sample review poster](docs/review.png) to see the folder checklist and commit range alongside the city.

## Make your city

Use Python 3.10+ and Git with `--no-lazy-fetch` support. The script has no third-party dependencies. Keep `gitsprawl.py` and `index.html` together. Run the command from their directory.

```sh
python gitsprawl.py "../your-repo"
```

Open `skyline.html` in a modern browser. Add the names option for a private view with folder and file labels.

```sh
python gitsprawl.py "../your-repo" --names --limit 750 -o named.html
```

The default window is 1,500 non-merge commits reachable from HEAD. Choose between 1 and 10,000. Existing output files are never overwritten. Use a local checkout with the required Git objects available.

### Controls

| Control | Action |
|---|---|
| Space | Play or pause when a button does not have focus |
| Left and right | Step through history |
| Q and E | Rotate the city |
| Hover a tower | Inspect its exact file touches and line churn |
| Select a tower or district | Highlight the district and show its strongest connections |
| Escape | Clear the selection |
| Speed button | Cycle through 0.5×, 1×, 2× and 4× |

Exports show the whole city with the current angle and metric. The PNG uses the selected date. The clip replays the complete period and needs a browser supporting WebM recording. Keep the tab active while recording.

## Read the skyline

- **Districts** are top-level directories. Files in the root share a district. A tower represents one file path or a labeled group of paths. Layout uses the whole selected history to keep locations stable during playback.
- **File touches** count each changed path once per commit. Editing three files in one commit contributes three touches. **Line churn** adds inserted and deleted lines. Binary changes add a touch and zero lines.
- **Bridges** count commits shared by two districts. Editing ten files across two districts in a single commit adds one connection. A bridge appears after the second shared commit. Up to three are shown, ranked by count with district order breaking ties. Shared work can suggest a review question. It cannot establish a code dependency.
- **Review notes** compare each partner's frequency when the selected district changes with its frequency across all commits through the playhead. With no selection the most frequently edited ungrouped district is used. Broad refactors and small samples can skew both rates.
- **Keyboard controls** let you explore the map without a mouse. Tab to a district, then use Up and Down to select a folder, Home or End to jump, and Escape to clear. Left and Right step through time.
- **Undo** returns to the previous folder and timeline position after a switch or jump. One drag counts as one jump. After clearing a selection, **Restore view** brings back the folder, frame, rotation and height metric. Playback pauses at the restored frame.
- **Small samples** trigger a caution when a selected district has only one to four commits. Live announcements of shared commits and selected counts pause during playback.
- **No coupled folders** means zero shared commits among individually tracked folders. A single shared commit gets a separate notice because it falls below the bridge threshold. The demo and its exports carry a **Synthetic sample** label.
- **Scale** uses the selected cumulative metric divided by its maximum at the final frame, raised to 0.57. A minimum visible height and a viewport cap keep the city readable. Use the numbers for exact comparisons. Tower width, roof details and lights are decorative.
- **Limits** are nine districts and nine towers per district. When there is overflow the first eight stay separate and the last slot groups the rest. Grouped folders are excluded from bridge counts. File totals include deleted paths. Rename detection is off, so a rename can add deletion and creation churn.
- **Time** follows UTC commit timestamps. Frames group consecutive commits into at most 480 steps. The histogram shows activity in each interval. Heights and counts are cumulative up to the playhead.

## What stays private

The Python tool reads Git's numeric diff statistics and timestamps locally. By default it replaces repository and path labels before creating the HTML. It excludes source text, author identities, commit messages and commit IDs. The generated page embeds everything it needs. No API key, web server or account is required.

**Treat reports as potentially sensitive.** Dates, activity volumes and patterns remain visible. With `--names`, repository and path labels are embedded in the file. Review any export before sharing. The sample in this repository is synthetic.

## Verify

```sh
python -B -m unittest -v
node --test test_review.cjs
```

The Python tests create disposable Git histories and check merges, deleted and binary files, Unicode paths, privacy, time buckets, grouping and shared commit counts. The optional Node tests run the seeded demo with a minimal DOM and check review totals and timeline changes.

## License

[MIT](LICENSE) © 2026 mohesh1502
