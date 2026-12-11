# LayerCost printer library audit, December 10, 2026

Built in parallel by six desk agents tonight. Human hour estimate discarded.

## Counts
Records: 136 distinct FDM models. Brands: 32. Target was at least 100 models and 25 brands. Strict counting: no colors, bundles, combos, modules, resin. Duplicate ids: none. Every record has maker verified build volume and maker source URL.

Brands: AnkerMake/eufyMake 2, Anycubic 6, Artillery 6, BCN3D 4, Bambu Lab 9, BigRep 3, Craftbot 3, Creality 13, Elegoo 6, FLSUN 3, Flashforge 6, Flyingbear 2, Geeetech 7, Intamsys 2, Kingroon 5, Longer 4, LulzBot 3, Markforged 3, Mingda 1, Modix 4, Prusa Research 7, QIDI 6, Raise3D 3, Rat Rig 1, Snapmaker 5, Sovol 3, Tiertime 4, Tronxy 6, Two Trees 1, UltiMaker 3, Vision Miner 1, Zortrax 4

## Coverage, missing visible
Build volume 136 of 136. Source URL 136 of 136. Max nozzle present 92, missing 44. Max bed present 95, missing 41. Default nozzle present 75, missing 61. Enclosure present 47, unknown 89. Materials present 80, missing 56.

Missing means the maker page retrieved did not state it plainly, spec tables sat in images, or maker values conflicted. Nothing was invented, transferred from a sibling model, copied from slicer profiles, or taken from a rival app. Claude must show missing as missing and never default a temperature.

## Sample verification by coordinator
Bambu Lab P2S 256 by 256 by 256 matches maker specs page. Creality K1 220 by 220 by 250 matches maker compare page. QIDI Plus4 305 by 305 by 280 matches maker pages. Elegoo Neptune 4 Pro checked against maker page in audit run.

## Caveats for Claude
1. Enclosure unknown is common because pages show a photo but do not state it. A follow up pass can verify enclosure from maker manuals, still not from photos alone in data.
2. Some records rely on maker search snippet text after a page open rate limit. Source URL is still maker.
3. Delta round beds noted in notes. Dual extruder and IDEX volumes noted.
4. Plain text brand names only, no logos, non affiliation notice required in app.
5. This is desk data for Claude to import into his schema, with data date December 10, 2026 and source ledger intact. Exact shipped count may be stated only after import and his own validation.

Files: printers.json merged, plus six group files.
