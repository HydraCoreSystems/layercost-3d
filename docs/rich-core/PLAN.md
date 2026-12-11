# LayerCost rich core plan (December 10, 2026)

Branch `rich-core`, based on `android-1.0.0` at 9c7053c (Wave 1 fixes and version code 2 included). Nothing here is merged to `main` or `android-1.0.0`, and nothing is submitted to a store.

## Where each slice stands

| Slice | State | Marketing line earned today |
| --- | --- | --- |
| 0 Foundation | Code and 60 tests landed. Tab proof at small phone width owed. | None. Foundation is not a feature. |
| 1 Import wedge | Reader, receipt, quote wiring, profit per printer hour landed with 16 reader tests. Real named slicer files owed. Share import from the phone file picker owed. Phone proof owed. | None yet. Needs real files and a phone. |
| 2 Settings library | Data pipeline started: pinned Open Filament Database census script and first census. Printer records, Print Brief, Decision Receipt not started. | None. |
| 3 to 6 | Not started. | None. |

## Slice 0 as built
- `src/records/migrations.ts`: schema version 1, a ladder with one rung per version, a save from a newer build is never loaded or overwritten.
- `src/records/types.ts`: Machine Record, Spool Record, Print Brief, Slice Receipt, job ledger entry, source ledger entry. Unknown is null, never zero. Every receipt value carries read, inferred, person, maker, assumption or unavailable.
- `src/records/backup.ts` and `src/services/backupFiles.ts`: backup file with an envelope, restore with a confirm, older web export still readable, plan tier never written or restored.
- Defect fixed: a list a person emptied on purpose is no longer refilled with demo data on load.
- Shop time zone field exists in the save. The screen to set it is owed.

## Slice 1 as built
- `src/engine/sliceReceipt.ts` reads sliced 3MF and G code. It labels each number read, inferred or unavailable, strips addresses, credentials and private paths, refuses oversize, corrupt, unsliced and hostile files, and inflates only two named archive entries.
- Existing defects it replaces on the import path: the old reader estimated 3MF purge at 22 percent, estimated mesh grams from volume, added all plates together, and kept the old plate quantity so a plate total could be multiplied. Pasted text no longer invents a 1h 30m time.
- Import now sets the quote to one whole plate and says so. Spools are matched by material only when exactly one spool fits.
- Fixtures in the tests are synthetic and say so. Real files from named slicer versions are owed (see below).

## Data pipeline (Slice 2 long pole, started)
- `scripts/data/ofd-census.mjs` counts a checkout of the Open Filament Database and records the commit, date and license file hash. First run, commit 275fdb03d571f6c4433f00dc419ef73ef3fcdbdb dated December 10, 2026: 186 brands, 782 materials, 2,285 filaments, 16,264 variants, 25,536 sizes. These are raw checkout counts before any quality filter. MIT license confirmed in the checkout.
- Next: a quality filter and a shipped filtered snapshot with its own counts, version, hash and a licenses screen. Logos are never copied.
- Printer records: built model by model from maker pages in our own schema. Desk agents deliver the records in parallel into data/printers. The validator and census check each file the moment it lands, and the launch count only moves on strictly counted records.

## What I need from the desk
1. Real sliced files, one each where possible: Bambu Studio 3MF (single color, multicolor), OrcaSlicer G code, PrusaSlicer G code, UltiMaker Cura G code. Name the slicer versions. Without them no slicer may be named in public copy.
2. The license tester phone for build proof on each slice. A successful build is not phone proof.
3. A ruling on six tabs after seeing pictures (owed from me first).

## Maintenance, said plainly
Nothing runs by itself. The monthly work is: rerun the census script against a fresh checkout, review the diff, rerun the quality filter, rebuild the snapshot, check printer pages for changes, and ship a data update. I do that when a session is started for it, or when a scheduled task is set up for it. The desk or Phil must start that session or approve the schedule, or the data date goes stale and the app says so on screen.

## Order
Same as the release message. One argued change: build the Slice 2 data pipeline beside Slice 1, as instructed, and put the six tab picture proof ahead of any new tab so the layout call is made early.

## Printer library status, 2026-12-10

Imported 136 desk records in 32 brands, strict census 0 problems. Follow up pass fixed three wrong source links (Prusa CORE One, Prusa MINI+, Bambu P1P) and filled fields on 9 records from maker pages, all linked. Core field test (build volume, hotend, bed, nozzle size list, enclosure, materials all present) is met by 1 record of 136, so the 95 percent claim is not made. Largest gaps: nozzle size list (3 present), enclosure (50), materials (81). Rebuild order: import script, then follow up script.

## Trial and rewards, 2026-12-10 (Phil approved)

Built: Studio trial (device local, beside the verified plan, never in a backup, a reset or a restore gives nothing back), free first imported job priced at Pro depth, earned filament slots (one per distinct imported job with a recorded outcome, 5 slots in total at most), second job compare (free once, then Pro), outcomes memory (one tap, travels in backups). Rich core gate table lives in `src/services/tierGates.ts`; the trial lifts the whole plan to Studio so every row opens. Open for Phil: trial length (one value, `PERK_CONFIG.studioTrialDays`), and whether a store run trial should replace the local one (needs a store console change, not made). Pro price untouched.
