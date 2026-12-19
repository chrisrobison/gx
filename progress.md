Original prompt: Please address all five gaps from the project review: corrupt-save recovery, deployment gating, portable browser regression coverage, Grass Roots completion/pacing evidence, and documentation drift.

- Updated the checkout to upstream 9a93a02 before making changes.
- Baseline: 60 tests pass in upstream CI; local pre-update suite passed all 50 tests.
- Grass Roots baseline simulation: balanced and automation-first do not complete in 12 hours; cheapest completes in 11h52m. Contract income is missing from purchase estimates.
- Implementing recovery that preserves the original autosave and provides a download before starting fresh.

- Added safe startup restoration with original-save download, backup before starting fresh,
  and overwrite prevention when recovery storage is full. Added node and browser regression cases.
- Pages calls the reusable CI workflow and deploys only after tests, validation and browser checks pass.
- Added portable Node Playwright runner, automatic local server, desktop/touch coverage,
  screenshots, strict error handling, and a Python compatibility wrapper.
- Grass Roots: models were at Z=106 while facility interactions/labels were at Z=22. Aligned
  models with facilities, added depot, greenhouse, compost bays, park pavilion, clubhouse,
  planters, benches and goals; added collision footprints and corrected initial view.
- Browser tests uncovered invalid Grass Roots audio loop fields that prevented Start from
  reaching gameplay; replaced them with the engine's oscillator definitions.
- Added Grass Roots simulator hooks for cut-height travel and contract-income estimates,
  fractional-tick save persistence, completion tests across strategies/seeds, optional fleet
  and industrial-mower coverage. All six default-seed strategies finish economic victory
  and unlock all five contracts in 7h43m–11h49m. Reports are in docs/sim-grass-roots.json.
- Added Snowbound README, Unreleased changelog, browser/recovery docs and balance evidence.

Validation completed locally:
- npm test: 68 passed, zero failures.
- All six game definitions: zero errors and warnings.
- Portable browser suite: all six games on desktop and touch; parse/restore recovery,
  recovery download, failed-import rollback, full-storage overwrite protection.
- Focused Grass Roots browser checks additionally exercise real mouse mowing, yard unloading
  and Garden Center interaction, with landmark screenshots inspected visually.
- Skill Playwright action client was run and its final screenshot/text state inspected.
- Added docs/screenshots/grass-roots.png and checked relative documentation links.

Remaining product work: Grass Roots still represents grass as terrain rather than individual
blades or directional stripes. Its economic victory is a documented 7–12 simulated hours;
real-player pacing and phone GPU performance still need human/device testing.

- First GitHub gated run passed all 68 tests and validation, then blocked deployment on a
  browser assertion: Linux Escape releases native pointer lock and can require a new click.
  Updated the runner to exercise the visible Resume/retry flow and assert resumed play.
  Re-ran the full local desktop/touch browser suite successfully before pushing the correction.
