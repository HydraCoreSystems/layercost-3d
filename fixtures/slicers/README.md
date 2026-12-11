# Real slicer fixtures

Drop real files here and the test in `src/engine/__tests__/realFixtures.test.ts` picks them up on its own.

Name each file `<slicer>-<version>__<what>.gcode` or `.3mf`, for example `orca-2.3.0__benchy-pla.gcode`.
Next to it put `<same name>.expect.json` with what the slicer's own screen showed:

```json
{ "grams": 14.2, "seconds": 3120, "material": "PLA", "slicer": "OrcaSlicer" }
```

Rules: files must be real exports from the named slicer version, with a small model, no personal paths or
account names inside. Tolerance is 0.1 g and 1 second. Until files exist the test says how many it found.
