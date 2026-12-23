# Rhyme Studio v1.0.9

A quiet, single-box songwriting tool with full ghostwriter awareness, **common-word frequency ranking** over a 4-index CMUdict dictionary (124,082 words), automatic **song structure labeling**, **×** bar removal, **auto-saving & Saved songs library**, and fast two-stage background reading (`100ms` local CMUdict sounds + `260ms` `gemini-3.5-flash-lite` aware bars with server-side TTL caching).

## Project Directory Structure

```text
.
├── .env.example                 # Environment variable placeholders (GEMINI_API_KEY, APP_URL)
├── .gitignore                   # Git ignore rules
├── README.md                    # Project structure, versions, API overview, and scripts
├── index.html                   # HTML entry point with synced metadata and Google Fonts
├── metadata.json                # App metadata & server-side Gemini capability declaration
├── package.json                 # Pinned runtime/dev dependencies (v1.0.9, Node >=22.0.0)
├── bun.lock                     # Dependency lockfile
├── tsconfig.json                # TypeScript compiler configuration (ES2022, bundler)
├── vite.config.ts               # Vite bundler + Tailwind CSS v4 configuration
├── server.ts                    # Express server + timing headers + TTL cache + REST API v1
├── public/
│   └── assets/
│       └── aistudio/
│           ├── cmudict_16a0b177.json  # 124,082-word CMU Pronouncing Dictionary
│           ├── app_980db98f.js        # Original Phase 2 v2 prototype script (reference)
│           ├── index_fd03f013.html    # Original Phase 2 v2 prototype HTML (reference)
│           └── README_9a1593fc.md     # Original Phase 2 v2 README (reference)
├── server/
│   ├── commonWords.ts           # Frequency-ranked everyday songwriting vocabulary filter
│   ├── lexicon.ts               # 4-index CMUdict engine (exact, slant, vowel, last-vowel)
│   └── openapi.ts               # Machine-readable OpenAPI 3.0.3 specification builder
├── shared/
│   ├── phonetics.ts             # Shared ARPAbet validation, stress/syllable & rhyme engine
│   ├── songPatterns.ts          # Song-arc analysis, rhyme scheme & automatic section labels
│   └── types.ts                 # Shared TypeScript types, APP_VERSION (1.0.9) & constants
└── src/
    ├── main.tsx                 # React 19 entry point
    ├── index.css                # Tailwind v4 theme tokens and accessible base styles
    ├── App.tsx                  # Single-box Write view + Saved + Dictionary + API Docs
    ├── lib/
    │   ├── api.ts               # Typed REST API client (AbortSignal + instant rhyme/paint checks)
    │   ├── storage.ts           # localStorage persistence (v1.0.9 + full legacy migration)
    │   └── vowelColors.ts       # Dark-studio color palette for all 15 ARPAbet vowel families
    └── components/
        ├── PaintedPhrase.tsx    # Hero syllable sound tiles & inline echo-aware painted bars
        ├── SavedSongsView.tsx   # Reopen, rename, delete & pull hooks/bars into later songs
        ├── LexiconView.tsx      # Pronunciation lookup, ARPAbet overrides & saved phrases
        ├── ApiDocsView.tsx      # Live OpenAPI 3.0.3 viewer with interactive route tester
        └── PhonemeTail.tsx      # Monospace ARPAbet display highlighting the rhyme tail
```

## Runtime & Pinned Dependency Versions

**Node.js:** `>=22.0.0` (verified on `v22.24.0`).

### Dependencies
| Package | Pinned Version |
| --- | --- |
| `@google/genai` | `2.32.0` |
| `@tailwindcss/vite` | `4.3.5` |
| `@vitejs/plugin-react` | `6.4.0` |
| `dotenv` | `17.4.2` |
| `express` | `4.22.3` |
| `lucide-react` | `0.546.0` |
| `react` | `19.3.1` |
| `react-dom` | `19.3.1` |
| `vite` | `8.4.5` |

### Dev Dependencies
| Package | Pinned Version |
| --- | --- |
| `@types/express` | `4.17.25` |
| `@types/node` | `22.20.8` |
| `@types/react` | `19.3.4` |
| `@types/react-dom` | `19.3.0` |
| `autoprefixer` | `10.7.1` |
| `esbuild` | `0.25.12` |
| `tailwindcss` | `4.3.5` |
| `tsx` | `4.23.16` |
| `typescript` | `7.1.2` |

## REST API v1 Endpoints

Every `/api/*` response includes `X-Timestamp` (ISO-8601) and `X-Response-Time` (`ms`). Full OpenAPI `3.0.3` docs are served live at `GET /api/docs` and inside **API Docs**.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/suggest` | Generates 5 ghostwriter-aware bars (`story`, `hook`, `repeat`, `callback`, `bridge`) via `gemini-3.5-flash-lite` + cross-bar CMUdict verification & TTL cache |
| `POST` | `/api/rephrase` | Rewrites the active bar 4 cleaner, sharper ways with full song context & TTL cache |
| `POST` | `/api/paint` | Splits a phrase (and optional batch `items`) into ARPAbet vowel-painted syllables, sound map, and vowel families |
| `POST` | `/api/analyze` | Extracts trailing phrase window, syllable count, stress pattern, and ARPAbet variants |
| `POST` | `/api/rhymes` | Searches frequency-ranked exact, consonant-class slant, and vowel CMUdict indexes |
| `POST` | `/api/pronounce` | Resolves ARPAbet pronunciations for any word or phrase with user overrides |
| `GET` | `/api/random` | Returns a curated random starter phrase pre-painted with CMUdict vowel tiles |
| `GET` | `/api/seed` | Returns delivery styles, tonalities, and curated starter phrases |
| `GET` | `/api/health` | Returns app version (`1.0.9`), API version (`v1`), CMUdict index counts, and model status |
| `GET` | `/api/docs` | Returns the live OpenAPI `3.0.3` JSON specification |

## Scripts

- `npm run dev` — Starts Express + Vite middleware server (`tsx server.ts`) on port `3000`.
- `npm run build` — Compiles the frontend bundle to `dist/` via Vite.
- `npm start` — Runs the production Express server (`node server.ts`).
- `npm run lint` — Runs TypeScript type checking (`tsc --noEmit`).
