# Contact Standard — technical reference

[Project README](README.md)

## Input and output

Input is UTF-8 CSV (BOM accepted). Required headers:
`First Name`, `Last Name`, `Phone 1 - Value`. Names may be empty.
Optional fields: `Phone 2 - Value` through `Phone 4 - Value`.
Duplicate headers, malformed rows, inconsistent field counts, empty files and
header-only files are rejected. CLI limits are 50 MiB and 100,000 input rows; the
in-memory core has no claim of constant-memory or unbounded-scale processing.

| Output column | Meaning |
|---|---|
| `first_name` | Stripped first name, or empty |
| `last_name` | Stripped last name, or empty |
| `selected_phone` | Selected local `09xxxxxxxxx` representation |
| `mobile_operator` | Heuristic prefix group, or `Other/Unknown` |

Output is UTF-8-SIG, including its four headers when every input row is rejected.
Rows without any valid mobile-number format are omitted and counted. Source records
are not modified. Output contains personal data and must remain private.

### Normalization and selection

Supported shapes include `09â€¦`, ten-digit `9â€¦`, `989â€¦`, `+989â€¦`, `00989â€¦`, Persian
and Arabic digits, and common visual separators. Invalid lengths, landlines,
embedded arbitrary text, unsupported characters, control whitespace (including
quoted CSV tabs/newlines), oversized values and malformed plus signs are
rejected; an ambiguous number is not repaired into a plausible recipient.
Ordinary ASCII spaces and visual separators are still accepted. Phone cells
are validated **before** trimming so hidden controls cannot be discarded.

Within each contact, equivalent normalized numbers are suppressed. Preference is
**MCI â†’ Irancell â†’ Rightel â†’ Other/Unknown**, then original phone-field order for
ties. This is a transparent product rule, not a universal recommendation.

Prefix classification is a conservative heuristic, not a current carrier registry.
Ambiguous `0931`, `0932` and `0934` groups are intentionally left `Other/Unknown`.
Unknown groups remain usable if their number shape is valid. Rules are in
`src/constants.py`; they neither resolve mobile-number portability nor prove
allocation, current service or ownership.

Different contact rows sharing a selected number are **preserved**, even with
identical names. `Repeated selected numbers across records` counts output rows
after the first occurrence of each selected number. It does not merge people or
claim globally unique recipients. Candidate/invalid/within-row metrics inspect only
the first four configured phone fields; empty optional values are not errors.

## Local file and privacy safeguards

A complete output is written to a private temporary file in the destination
folder, flushed, then atomically published. Without `--overwrite`, atomic
create-if-absent prevents a competing writer from being overwritten. Filesystems
that cannot support this operation fail safely. With explicit overwrite, the
complete replacement is atomic. A failed/interrupted write removes its temporary
file and does not truncate an existing output. Power-loss durability still depends
on the filesystem; atomic publication is not a backup policy.

New output files use restrictive creation permissions where supported. Keep input,
output and their parent directories private; protect backups and host access too.
Do not commit datasets or attach them to Issues, PRs or public services. The tool
intentionally writes the requested normalized file: **there is no zero-retention
claim or automatic deletion**. Apply an authorized retention policy and delete
inputs, outputs and backups when appropriate. Spreadsheet software can interpret
untrusted names as formulas; import CSV columns as text rather than trusting a
file extension. Names are preserved, not rewritten as a spreadsheet-safety policy.

## Historical Hugging Face Static Space

Separately from the working GitHub Pages browser tool, `hf-space/index.html` is a self-contained HTML/CSS preview
of fixed synthetic input and its actual Python core output. It has no scripts,
upload controls, contact textboxes, backend processing or user-generated downloads.
Gradio and its Pillow dependency were removed because this presentation needs no
Python/GPU runtime on the hosting platform. No vulnerable dependency is suppressed.

From an installed checkout, regenerate with `python scripts/build_demo.py` or check
for drift with `python scripts/build_demo.py --check`. The generator calls the
same core as the CLI; it does not reimplement normalization in another language.
Its fixture is explicitly synthetic, deterministic and network-free. Tests compare
the HTML tables/counters with the core and CLI CSV contract. The committed page
is reviewable and works without a network connection after opening it locally.

The Space metadata uses [Static HTML SDK](https://huggingface.co/docs/hub/spaces-sdks-static).
Only `hf-space/README.md` and `hf-space/index.html` are staged for publication.
No source package, contact datasets or environment files belong in that payload.
The sync workflow remains manual-only and requires explicit approval on master.
The first owner-approved Static Space publication succeeded on 2026-10-24;
subsequent runs still require separate owner approval.

The approved publication on 2026-10-24 deployed Static HTML to the Space and
removed `app.py` and `requirements.txt` from the current remote file tree.
[Publication workflow](https://github.com/AlirezaBelal/iran-contact-data-pipeline/actions/runs/40119605303)
and [Hugging Face commit](https://huggingface.co/spaces/AlirezaBelal/iran-contact-data-pipeline/commit/067d1453b9d042c0a6873eb052524740956694cf)
record that release. Current-tree removal does **not** establish deletion of earlier
Git revisions, hosting caches, runtime files or access logs. The owner must assess
historical retention independently; never upload real contact data to the public
Space. See [Space source notes](hf-space/README.md).

## Development and verification

```bash
python -m unittest discover -s tests -v
python -m pip install coverage ruff build twine pip-audit
coverage run --source=src,scripts -m unittest discover -s tests
coverage report --show-missing --fail-under=80
python benchmarks/benchmark_pipeline.py --rows 10000
python -m build
python -m twine check dist/*
```

The CLI requires Python 3.11 or newer. The test matrix covers Python 3.11–3.14.
Python 3.12 is the reference for build and quality tooling.
The build backend requires `setuptools>=84.2.1` across supported versions.

All tests run on Python 3.11-3.14 without Gradio. Full coverage includes the core
and generator using `--source=src,scripts`. CI checks committed HTML against fresh
core output, Ruff correctness, dataset hygiene, runtime/build dependency advisories,
wheel/sdist validity and an independently installed wheel. No CI job publishes or
processes real contacts. Install build tools with `pip install -r requirements-build.txt`.

[Benchmarks](BENCHMARKS.md) use synthetic data without unstable timing gates.
The core retains `itertuples()` and does not add distributed processing or another
DataFrame framework. [Security guidance](SECURITY.md) covers private reporting.
MIT licensed; no CRM, telecom lookup, consent verification or messaging service is included.

## Browser implementation and verification

The standalone website and workbench live in `docs/`, including the product and creator information in [About](docs/about.html); Pages publishes only that
folder. JavaScript has no runtime dependencies. The Python CLI remains separately
supported with its existing atomic output and strict validation contract.

```bash
node --test tests/browser_demo.test.cjs
python -m unittest discover -s tests -v
```

Parity tests cover supported formats, Persian/Arabic digits, controls, malformed
values, operator priority, duplicates, empty names, metrics, schema, and export.
Core rules match on tested fixtures. Deliberate boundaries: Python's CLI allows
50 MiB / 100,000 rows; browser allows 1 MiB / 1,000. CSV parsers are independent:
the browser rejects quotes outside quoted fields more strictly than Python's CSV
reader. Both require consistent row widths. Browser review labels/pagination are
presentation features. Browser formula escaping differs from name-preserving CLI
exports; neither should be opened blindly in spreadsheet software.

The browser QA workflow tests Chromium, Firefox, and WebKit at 320, 375, 390, 768, 1024, 1440, and
1920px, real synthetic file import/export, failures, reset/read races, keyboard
focus, RTL/table scrolling, axe WCAG checks, and a zero-external-request boundary.
Synthetic-only screenshots and JSON results are retained as Actions artifacts for
14 days. Production QA verifies the actual published release after merge.
