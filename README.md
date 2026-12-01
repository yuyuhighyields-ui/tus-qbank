# TUS QBank

Offline-first question bank (PWA) built from:
- `TUS_2001-2021_Subject_Organized.docx` — 8,722 questions
- `TUS_2022-2023_Subject_Organized.docx` — 720 questions

**Total: 9,442 questions · 13 subjects · 148 subtopics.**

## Integrity
- Every question's text, options and answer key were extracted programmatically and verified line-by-line against the source documents (0 differences).
- Nothing in the source was reworded or corrected; machine-translation errors in the source remain as they are.
- 521 items have no answer key in the source (mostly 2015 recall lists) — shown, but never scored. 397 recall items have no options.
- Added content (explanations, lab values, calculator) is labelled as **added** and kept in separate files.

## Explanations
| Subject | Explained |
|---|---|
| Physiology | 350 / 350 |
| Others | pending (subject by subject) |

Format per question: why the keyed answer is correct · why each other option is wrong · educational objective · source note when the source text or key looks problematic (key never changed).

## Features
Tutor & timed modes · custom test builder (subject/subtopic, year range, basic/clinical, unused/incorrect/marked/correct pools) · suspend & resume · mark/flag · highlight · strike-out · notes & notebook · lab values with search · calculator · performance by subject/subtopic/year · search all questions · dark mode & text size · offline via service worker · optional Firebase sync · backup export/import.

## Files
```
index.html, app.css, app.js   UI and logic
sync.js, config.js            optional Firebase sync (config.js = your keys)
labs.js                       lab reference values (added content)
sw.js, manifest.webmanifest   offline + installable app
data/questions.json           all 9,442 questions (verbatim)
data/expl/<subject>.json      added explanations
```
Setup: see **SETUP-GUIDE.md**.
