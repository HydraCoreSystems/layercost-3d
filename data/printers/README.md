# Printer library delivery format

Each file is `data/printers/<brand-slug>.json`, a JSON array of `PrinterModelRecord`
(see `src/library/printerRecord.ts`). One distinct base model per record.

Rules the validator enforces:
1. Every fact has `sourceUrl` (https, the maker's own page, manual or spec sheet) and `accessed` (YYYY-MM-DD).
2. A fact with no maker source is left out. It then shows as missing in the app.
3. No source from a slicer profile repository, an app store listing, or another app's table.
4. A revision gets its own record only when capability differs: set `revisionOf` and `revisionNote`.
5. Core fields for the 95 percent test: buildVolumeMm, hotendMaxC, bedMaxC, nozzleDiametersMm, enclosure, makerMaterials.
6. Plain text names only. No logos, no official, authorized or certified wording.

Check a delivery: `npm run census:printers`
