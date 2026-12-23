# Rhyme Studio — Phase 2 v2

## Run
Extract the ZIP, open a terminal in this folder, run `python -m http.server 8000`, then visit `http://localhost:8000`. The pronunciation JSON is loaded with `fetch`; use a local server rather than opening the HTML as a `file://` URL.

## New in v2
- Selectable 2–5 word phrase window.
- Phrase-level phonetic comparison across every retained pronunciation combination.
- Rhyme tails extracted from the final primary-stressed vowel.
- Shared suffix comparison with exact, near/slant, partial and multisyllabic labels.
- Stress and syllable compatibility shown in each result.
- Larger starter phrase bank, including multiword candidates.
- Custom phrase bank persisted in browser local storage.
- User pronunciation overrides using ARPAbet.
- Song bars can be assigned to sections, reordered and deleted.
- Project JSON export includes overrides and phrase library.
- The six tonalities only provide a small ordering preference; they never rewrite text.

## Still not implemented
- Datamuse or any remote candidate provider.
- Large indexed corpus of multiword expressions.
- Internal-rhyme mode.
- Dialect-aware G2P / pronunciation inference.
- Calibrated confidence scores or human-rated benchmark.
- Drag-and-drop, multi-project persistence, cloud sync and collaboration.

## Accuracy note
This is a transparent prototype heuristic. It compares phoneme suffixes and stress patterns, but it is not yet a validated phonological rhyme judge. Results should be reviewed by writers and measured against a human-rated test set.
