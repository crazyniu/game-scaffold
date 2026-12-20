# 07 Milestones (template)

Order and acceptance per stage for a new game built from the scaffold. Meta systems, UI framework and packaging already work, so milestones follow gameplay -> content -> art -> release. One GitHub milestone per stage, one issue per independently acceptable task (`docs/05` §5). Fill in dates at kickoff. The new-game checklist issue (CLAUDE.md hard rule 16) runs alongside all stages.

| Milestone | Content | Acceptance |
|---|---|---|
| M0 Kickoff | `docs/00` steps 0-1: new repo, identity, `./run.sh check` green, checklist issue created | Test APK on the Android phone shows home, level, shop |
| M1 Gameplay | `docs/01` §1-3 written and confirmed by the owner; `core/<gameplay>/` rules + tests; board; level shell wired (skills, fail reasons, revive, task counters) | `./run.sh check`, `level-verify` pass; first 10 levels played on the Android phone, robot autoplay without errors (`docs/05` §9) |
| M2 Levels and difficulty | Level params or files, difficulty curve, hard / boss levels, downgrades; (for fine tuning) robot ruler and difficulty lab tiers | All levels solvable; owner plays the curve |
| M3 Art | Three concept images confirmed (style anchor); characters / cards, icons, backgrounds, loading screen, app icon drawn from them; every placeholder in `docs/00` step 5 replaced | Owner confirms the three concepts only (`docs/16` §2); the agent checks each set against them; `./run.sh check` image checks pass |
| M4 Numbers and copy | `economy.json` tuned (`eco-sim` shown to the owner); 18 languages, card names, chapter names; fonts re-subset | Every page opened in every language, no shrunk text |
| M5 Builds | iOS IPA and Android AAB from `./package.sh`, WeChat only if the game ships there; the owner's test build on their phone | `./run.sh release-audit` passes; the owner accepts the test build (no other device runs, `docs/16` §5) |
| M6 Release | `docs/06` checklist; real ad units; store copy and images; submission | Store review passed |

Show the owner after each stage (send screenshots) and move on only after confirmation. UI and art acceptance counts only when the owner has seen it on a device.
