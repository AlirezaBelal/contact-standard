# <img src="docs/favicon.svg" width="32" height="32" alt=""> Contact Standard · مخاطب‌یار

[![CI](https://github.com/AlirezaBelal/iran-contact-data-pipeline/actions/workflows/ci.yml/badge.svg)](https://github.com/AlirezaBelal/iran-contact-data-pipeline/actions/workflows/ci.yml)
[![Package source version](https://img.shields.io/badge/package%20source-1.0.0-blue)](setup.py)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-blue)](setup.py)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Contact Standard normalizes Iranian mobile numbers in contact CSV files. Use the Persian RTL workbench in your browser or the local Python CLI. The workbench lets you inspect rejected rows and warnings before exporting the accepted records.

[Open the web workbench](https://alirezabelal.github.io/iran-contact-data-pipeline/) · [راهنمای فارسی](README.fa.md) · [Technical reference](DEVELOPMENT.md)

[About Contact Standard](https://alirezabelal.github.io/iran-contact-data-pipeline/about.html) · [Creator’s website](https://alirezabelal.github.io/)

The site also provides a [user guide](https://alirezabelal.github.io/iran-contact-data-pipeline/guide.html) and a [reference for processing rules and review warnings](https://alirezabelal.github.io/iran-contact-data-pipeline/rules.html).

![Contact Standard browser workbench with synthetic review results](media/workbench.png)

## Browser quick start

1. Choose or drop an authorized UTF-8 CSV, or try the synthetic sample.
2. Process the file and review rejected rows and warnings.
3. Download the normalized CSV. Filters change the view, while the export includes all accepted rows.

The browser limit is **1 MiB and 1,000 data rows**. The report paginates results and supports comparison with the input rows.

## Safe quick start

The CLI requires Python 3.11 or newer. CI tests Python 3.11 through 3.14. Run the following in a fresh virtual environment from a cloned checkout:

```bash
python -m pip install .
contact-cleaner examples/contacts.example.csv outputs/cleaned.csv
```

The example is synthetic. The CLI accepts **50 MiB and 100,000 data rows**. It preserves the input file and requires explicit `--overwrite` for an existing output.

## Synthetic input and output

Input:

```csv
First Name,Last Name,Phone 1 - Value,Phone 2 - Value
کاربر,نمونه۱,09120000001,02100000000
```

Output:

```csv
first_name,last_name,selected_phone,mobile_operator
کاربر,نمونه۱,09120000001,MCI
```

The first three input columns are required. Additional phone columns through `Phone 4 - Value` are optional. Both tools accept UTF-8 with or without a BOM and write UTF-8 with a BOM. For equivalent formats in one row, the number is considered once. Preference is MCI, Irancell, Rightel, then Other/Unknown, with column order breaking ties. Rows that share a selected number remain separate. Prefix groups are heuristic and number formatting does not establish ownership, service status, or consent.

## Security and privacy

Browser processing stays in the current tab. The workbench has no contact upload, account, analytics, or persistent in-browser contact storage. Export creates a local file. Keep input and output files private. The browser guards formula-like cells with an apostrophe. The CLI preserves names, so import CSV columns as text when using a spreadsheet. See [SECURITY.md](SECURITY.md) for private reporting and the full data-handling boundaries.

## Project layout and tests

| Location | Purpose |
| --- | --- |
| `docs/` | Six static pages covering the workbench, rules, guide, CLI, privacy, and About, with a locally hosted font |
| `src/` | Python normalization core and CLI |
| `tests/` | Unit, parity, browser, privacy and publication checks |
| `examples/`, `benchmarks/` | Synthetic sample and benchmark |
| `hf-space/` | Separate static synthetic demonstration |

```bash
python -m unittest discover -s tests -v
node --test tests/browser_demo.test.cjs
```

See the [technical reference](DEVELOPMENT.md) for build, browser QA, CSV rules and deployment details, and [BENCHMARKS.md](BENCHMARKS.md) for measurement methodology. The project is licensed under the [MIT License](LICENSE). Vazirmatn is distributed under the [SIL Open Font License](docs/fonts/OFL.txt).
