# Contact Standard v1.0.0 — مخاطب‌یار

Draft notes for the first stable release. The owner approved the visual design. Functional acceptance and release authorization are pending.

- Persian RTL workbench with local drag-and-drop, validation, review reasons, filtering and CSV export.
- Six pages covering the workbench, rules, guide, CLI, privacy, and About. The CLI page offers copyable commands. About introduces the product and creator and links to the source and MIT license.
- Python 3.11+ CLI with atomic output handling and tested browser/Python normalization parity.
- Local Vazirmatn under OFL. GitHub Pages serves the static site without a contact upload endpoint.

The browser handles UTF-8 CSV up to 1 MiB and 1,000 records. The CLI handles up to 50 MiB and 100,000 records. Output keeps the four-column CSV contract. A number's format and prefix group do not establish ownership, service status or consent.
