import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  analyzePhrase,
  bestVariantMatch,
  buildMatchRecord,
  buildUnconfirmedRecord,
  computeVowelEchoOverlap,
  paintPhraseSyllables,
  sanitizeOverrides,
  summarizeSoundMap,
  tokenizePhrase,
} from './shared/phonetics.ts';
import { analyzeSongArc } from './shared/songPatterns.ts';
import {
  API_VERSION,
  APP_VERSION,
  DELIVERY_STYLES,
  LEXICON_SOURCE,
  SEED_PHRASES,
  SONG_SECTIONS,
  TONALITIES,
} from './shared/types.ts';
import type {
  AnalyzeResponse,
  ArcMeta,
  DeliveryStyle,
  HealthResponse,
  PaintResponse,
  PronounceResponse,
  RandomSparkResponse,
  RephraseResponse,
  RephrasedBar,
  RhymeMatch,
  RhymeMode,
  RhymesResponse,
  SeedResponse,
  SourceFilter,
  SuggestResponse,
  SuggestionRole,
  Tonality,
} from './shared/types.ts';
import { buildRhymePalette, findRhymes, loadAndIndexLexicon } from './server/lexicon.ts';
import { buildOpenApiSpec } from './server/openapi.ts';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const PORT = Number(process.env.PORT) || 3000;
const startedAt = Date.now();
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;

const suggestCache = new Map<string, { at: number; data: SuggestResponse }>();
const rephraseCache = new Map<string, { at: number; data: RephraseResponse }>();

function getCached<T>(map: Map<string, { at: number; data: T }>, key: string): T | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    map.delete(key);
    return null;
  }
  return hit.data;
}

function setCached<T>(map: Map<string, { at: number; data: T }>, key: string, data: T): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest) map.delete(oldest);
  }
  map.set(key, { at: Date.now(), data });
}

const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const lexiconIndex = loadAndIndexLexicon();

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function parseDelivery(val: unknown): DeliveryStyle {
  if (typeof val === 'string' && (DELIVERY_STYLES as string[]).includes(val)) {
    return val as DeliveryStyle;
  }
  return 'Natural';
}

function parseTonality(val: unknown): Tonality {
  if (typeof val === 'string' && (TONALITIES as string[]).includes(val)) {
    return val as Tonality;
  }
  return 'Conversational';
}

function parseMode(val: unknown): RhymeMode {
  if (val === 'internal' || val === 'assonance' || val === 'end') return val;
  return 'end';
}

function parseSource(val: unknown): SourceFilter {
  if (val === 'all' || val === 'phrases' || val === 'words') return val;
  return 'all';
}

function parseRole(val: unknown): SuggestionRole {
  if (val === 'hook' || val === 'repeat' || val === 'callback' || val === 'bridge') return val;
  return 'story';
}

function parseStringArray(val: unknown, maxItems = 200, maxLen = 180): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is string => typeof item === 'string')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length <= maxLen)
    .slice(0, maxItems);
}

function getBaseUrl(req: Request): string {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : req.protocol;
  const host = req.get('host');
  return host ? `${proto}://${host}` : '';
}

function cleanLine(raw: string): string {
  return raw
    .replace(/^\d+[.)]\s*/, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '512kb' }));

app.use('/api', (_req: Request, res: Response, next) => {
  const start = performance.now();
  res.setHeader('X-Timestamp', new Date().toISOString());
  const origJson = res.json.bind(res);
  res.json = (body: unknown) => {
    res.setHeader('X-Response-Time', `${(performance.now() - start).toFixed(2)}ms`);
    return origJson(body);
  };
  next();
});

// GET /api/health
app.get('/api/health', (_req: Request, res: Response) => {
  const payload: HealthResponse = {
    status: 'ok',
    product: 'Rhyme Studio',
    version: APP_VERSION,
    apiVersion: API_VERSION,
    lexicon: {
      source: LEXICON_SOURCE,
      entries: lexiconIndex.entryCount,
      exactTailBuckets: lexiconIndex.exactTailBuckets,
      slantTailBuckets: lexiconIndex.slantTailBuckets,
      vowelTailBuckets: lexiconIndex.vowelTailBuckets,
      seedPhrases: lexiconIndex.seedCount,
    },
    discovery: {
      provider: 'Gemini Interactions API',
      model: GEMINI_MODEL,
      configured: Boolean(aiClient),
    },
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
  };
  res.json(payload);
});

// GET /api/docs
app.get('/api/docs', (req: Request, res: Response) => {
  res.json(buildOpenApiSpec(getBaseUrl(req)));
});

// GET /api/random — Random songwriting starter phrase with painted vowel tiles
app.get('/api/random', (_req: Request, res: Response) => {
  const phrase = SEED_PHRASES[Math.floor(Math.random() * SEED_PHRASES.length)] ?? 'keep the peace';
  const paintedInfo = paintPhraseSyllables(phrase, lexiconIndex.raw);
  const payload: RandomSparkResponse = {
    version: APP_VERSION,
    phrase,
    syllables: paintedInfo.syllables,
    painted: paintedInfo.painted,
  };
  res.json(payload);
});

// POST /api/paint — Fast CMUdict syllable-by-syllable vowel painting for any line or batch of bars
app.post('/api/paint', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 240) : '';
  const overrides = sanitizeOverrides(body.overrides);
  const rawItems = parseStringArray(body.items, 40, 220);

  if (!text && rawItems.length === 0) {
    res.status(400).json({ error: 'Provide text or items to paint.', code: 'EMPTY_PAINT' });
    return;
  }

  const info = paintPhraseSyllables(text, lexiconIndex.raw, overrides);
  const payload: PaintResponse = {
    version: APP_VERSION,
    text,
    syllables: info.syllables,
    painted: info.painted,
    soundMap: summarizeSoundMap(info.painted),
    vowelFamilies: info.vowelFamilies,
    missingWords: info.missingWords,
    items:
      rawItems.length > 0
        ? rawItems.map((line) => {
            const p = paintPhraseSyllables(line, lexiconIndex.raw, overrides);
            return { text: line, painted: p.painted, syllables: p.syllables };
          })
        : undefined,
  };
  res.json(payload);
});

// GET /api/seed
app.get('/api/seed', (_req: Request, res: Response) => {
  const payload: SeedResponse = {
    version: APP_VERSION,
    tonalities: TONALITIES,
    deliveries: DELIVERY_STYLES,
    sections: SONG_SECTIONS,
    seedPhrases: SEED_PHRASES,
  };
  res.json(payload);
});

// POST /api/suggest — Full Ghostwriter Awareness backed by Song Arc + CMUdict Architecture
app.post('/api/suggest', async (req: Request, res: Response) => {
  const body = req.body ?? {};
  const line = typeof body.line === 'string' ? body.line.trim() : '';
  if (!line) {
    res.status(400).json({ error: 'Write a bar first to get suggestions.', code: 'EMPTY_LINE' });
    return;
  }

  const lineWords = tokenizePhrase(line);
  if (!lineWords.length) {
    res.status(400).json({ error: 'No recognizable words in that bar.', code: 'NO_WORDS' });
    return;
  }

  const delivery = parseDelivery(body.delivery);
  const overrides = sanitizeOverrides(body.overrides);
  const customPhrases = parseStringArray(body.customPhrases, 200, 120);
  const pinnedHooks = parseStringArray(body.pinnedHooks, 8, 180);

  // Full song history from overhead stack (plus active line if not already appended)
  const rawAllBars = parseStringArray(body.allBars ?? body.recentBars, 40, 180);
  const allBarsWithCurrent =
    rawAllBars.length > 0 && rawAllBars[rawAllBars.length - 1].toLowerCase() === line.toLowerCase()
      ? rawAllBars
      : [...rawAllBars, line];

  // Analyze full song arc, rhyme scheme, cadence, motifs, and hook candidates
  const arc = analyzeSongArc(allBarsWithCurrent, lexiconIndex.raw, overrides, pinnedHooks);

  const endingPhrase = lineWords.slice(-Math.min(3, lineWords.length)).join(' ');
  const targetFull = analyzePhrase(line, lexiconIndex.raw, overrides);
  const targetEnd = analyzePhrase(endingPhrase, lexiconIndex.raw, overrides);
  const targetLastWord = analyzePhrase(lineWords[lineWords.length - 1], lexiconIndex.raw, overrides);
  const primaryAnalysis =
    targetEnd && targetEnd.missingWords.length === 0 ? targetEnd : targetLastWord;

  const fullPrimary = targetFull?.variants[0] ?? null;
  const endPrimary = primaryAnalysis?.variants[0] ?? null;
  const missingWords = targetEnd?.missingWords ?? [];
  const anchorPaint = paintPhraseSyllables(line, lexiconIndex.raw, overrides);
  const soundMap = summarizeSoundMap(anchorPaint.painted);

  // Pull real CMUdict exact, consonant-class slant, assonance, and phrase banks
  const palette =
    primaryAnalysis && primaryAnalysis.missingWords.length === 0
      ? buildRhymePalette(lexiconIndex, primaryAnalysis, overrides, customPhrases)
      : { exact: [], slant: [], assonance: [], phrases: [] };

  const arcMeta: ArcMeta = {
    barCount: arc.barCount,
    phase: arc.phase,
    phaseLabel: arc.phaseLabel,
    rhymeScheme: arc.rhymeScheme,
    nextRhymeLetter: arc.nextRhymeLetter,
    avgSyllables: arc.avgSyllables,
    repeatedMotifs: arc.repeatedMotifs,
    pinnedHooks: arc.pinnedHooks,
    hookCandidate: arc.hookCandidate,
    rhymePalette: {
      exact: palette.exact.slice(0, 8),
      slant: palette.slant.slice(0, 6),
      assonance: palette.assonance.slice(0, 6),
    },
  };

  const basePayload: SuggestResponse = {
    version: APP_VERSION,
    model: null,
    source: 'cmudict',
    line,
    endingPhrase,
    syllables: fullPrimary ? fullPrimary.syllables : endPrimary ? endPrimary.syllables : null,
    stress: fullPrimary ? fullPrimary.stress : endPrimary ? endPrimary.stress : '',
    phonemes: endPrimary ? endPrimary.phones.join(' ') : '',
    tail: endPrimary ? endPrimary.tail.join(' ') : '',
    missingWords,
    painted: anchorPaint.painted,
    soundMap,
    arc: arcMeta,
    bars: [],
  };

  if (!aiClient || !primaryAnalysis || primaryAnalysis.missingWords.length > 0) {
    if (primaryAnalysis && primaryAnalysis.missingWords.length === 0) {
      const local = findRhymes(lexiconIndex, {
        targetAnalysis: primaryAnalysis,
        tone: 'Conversational',
        mode: 'end',
        source: 'all',
        maxResults: 6,
        customPhrases,
        overrides,
      });
      basePayload.bars = local.matches;
    }
    basePayload.note = !aiClient
      ? 'Showing local CMUdict exact and slant rhymes. Configure GEMINI_API_KEY in Settings > Secrets for full ghostwriter awareness.'
      : `Add a pronunciation override for "${missingWords.join(', ')}" to match its sound accurately.`;
    res.json(basePayload);
    return;
  }

  const targetTail = endPrimary?.tail.join(' ') ?? '';
  const targetSyllables = arc.nextTargetSyllables || fullPrimary?.syllables || 9;

  const cacheKey = [
    line.toLowerCase(),
    delivery,
    allBarsWithCurrent.join('|'),
    pinnedHooks.join('|'),
    JSON.stringify(overrides),
  ].join('::');

  const cachedSuggest = getCached(suggestCache, cacheKey);
  if (cachedSuggest) {
    res.json(cachedSuggest);
    return;
  }

  // Concise numbered song transcript for fast, full-awareness ghostwriter context
  const songTranscript = arc.analyzedBars
    .map((b) => {
      const tags: string[] = [b.rhymeLabel];
      if (b.isHook) tags.push('HOOK');
      return `${b.index + 1}.[${tags.join('/')}] ${b.text}`;
    })
    .join('\n');

  const prompt = [
    `Song (${arc.phaseLabel}, ${arc.rhymeScheme}->${arc.nextRhymeLetter}, ~${targetSyllables}syl, ${delivery}):`,
    songTranscript,
    `Goal: ${arc.guidance}`,
    `Anchor: "${line}" (end: "${endingPhrase}", tail: ${targetTail})`,
    soundMap ? `Whole-bar sound map (echo vowels INSIDE the message too, not only the last word!): ${soundMap}` : '',
    arc.repeatedMotifs.length > 0 ? `Motifs: ${arc.repeatedMotifs.join(', ')}` : '',
    arc.pinnedHooks.length > 0
      ? `Pinned hooks: ${arc.pinnedHooks.map((h) => `"${h}"`).join(' | ')}`
      : arc.hookCandidate
        ? `Echo candidate: "${arc.hookCandidate}"`
        : '',
    palette.exact.length ? `Exact: ${palette.exact.slice(0, 6).join(', ')}` : '',
    palette.slant.length ? `Slant: ${palette.slant.slice(0, 5).join(', ')}` : '',
    palette.assonance.length ? `Vowel: ${palette.assonance.slice(0, 4).join(', ')}` : '',
    palette.phrases.length ? `Phrases: ${palette.phrases.slice(0, 3).join(' | ')}` : '',
    'Return 5 natural spoken NEXT bars as JSON {text, role, why (2-4 words)}.',
    'Echo the INTERNAL vowel flow and emotional tone of the message—not just the final syllable.',
    'Roles: story, hook, repeat, callback, bridge. Mix story + hook/repeat/callback when >=3 bars.',
    'Use natural contractions & everyday rhythm. No clichés or nonsense.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const interaction = await aiClient.interactions.create({
      model: GEMINI_MODEL,
      system_instruction:
        'Full-awareness ghostwriter. Natural spoken lyrics only. Think in story arcs, hooks, callbacks, and real rhyme families. Output strict JSON.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            bars: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  role: {
                    type: 'string',
                    enum: ['story', 'hook', 'repeat', 'callback', 'bridge'],
                  },
                  why: { type: 'string' },
                },
                required: ['text', 'role', 'why'],
              },
            },
          },
          required: ['bars'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as { bars?: unknown };
    const rawItems = Array.isArray(parsed.bars) ? parsed.bars : [];
    const lastTargetWord = lineWords[lineWords.length - 1]?.toLowerCase();

    const seen = new Set<string>([line.toLowerCase()]);
    const verified: RhymeMatch[] = [];

    for (const item of rawItems) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as { text?: unknown; role?: unknown; why?: unknown };
      const text = typeof obj.text === 'string' ? cleanLine(obj.text) : '';
      const key = text.toLowerCase();
      if (!text || seen.has(key)) continue;
      seen.add(key);

      const role = parseRole(obj.role);
      const why = typeof obj.why === 'string' ? obj.why.trim().slice(0, 48) : undefined;
      const candWords = tokenizePhrase(text);
      if (!candWords.length) continue;

      const fullCand = analyzePhrase(text, lexiconIndex.raw, overrides);
      const candLastWord = analyzePhrase(candWords[candWords.length - 1], lexiconIndex.raw, overrides);

      // Compare against active anchor line OR earlier song bars (callbacks / ABAB / hooks!)
      let bestRecord: RhymeMatch | null = null;
      if (candLastWord && candLastWord.missingWords.length === 0) {
        const cmp = bestVariantMatch(primaryAnalysis, candLastWord, 'end');
        if (cmp && cmp.kind !== 'No match') {
          bestRecord = buildMatchRecord(text, cmp, 'Conversational', 'gemini');
          if (candWords[candWords.length - 1] === lastTargetWord && role !== 'repeat' && role !== 'hook') {
            bestRecord.score -= 10;
          }
        } else {
          const cmpAsson = bestVariantMatch(primaryAnalysis, candLastWord, 'assonance');
          if (cmpAsson && cmpAsson.kind !== 'No match') {
            bestRecord = buildMatchRecord(text, cmpAsson, 'Conversational', 'gemini');
          } else {
            // Check if this bar rhymes with an earlier bar (e.g. ABAB partner or hook callback)
            for (const prevBar of arc.analyzedBars.slice(0, -1).reverse()) {
              const prevWords = tokenizePhrase(prevBar.text);
              const prevEnd = prevWords.length ? prevWords[prevWords.length - 1] : '';
              if (!prevEnd) continue;
              const prevAnalysis = analyzePhrase(prevEnd, lexiconIndex.raw, overrides);
              if (!prevAnalysis || prevAnalysis.missingWords.length > 0) continue;
              const cmpPrev = bestVariantMatch(prevAnalysis, candLastWord, 'end');
              if (cmpPrev && cmpPrev.kind !== 'No match') {
                bestRecord = buildMatchRecord(text, cmpPrev, 'Conversational', 'gemini');
                break;
              }
            }
          }
        }
      }

      if (!bestRecord) {
        bestRecord = buildUnconfirmedRecord(
          text,
          'gemini',
          'Conversational',
          targetTail,
          endPrimary?.phones.join(' ') ?? '',
        );
      }

      if (fullCand && fullCand.variants[0]) {
        bestRecord.syllables = fullCand.variants[0].syllables;
        bestRecord.stress = fullCand.variants[0].stress;
        bestRecord.syllableDelta = Math.abs(targetSyllables - bestRecord.syllables);
      }
      const candPaint = paintPhraseSyllables(text, lexiconIndex.raw, overrides);
      const echo = computeVowelEchoOverlap(anchorPaint.painted, candPaint.painted);
      bestRecord.painted = candPaint.painted;
      bestRecord.echoOverlap = echo.overlap;
      bestRecord.echoCount = echo.count;
      bestRecord.role = role;
      bestRecord.why = why;
      verified.push(bestRecord);
    }

    basePayload.model = GEMINI_MODEL;
    basePayload.source = 'gemini+cmudict';
    basePayload.bars = verified.slice(0, 5);
    setCached(suggestCache, cacheKey, basePayload);
    res.json(basePayload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate next bars.';
    console.error('[api/suggest]', message);
    res.status(502).json({
      error: 'Could not reach the ghostwriter service right now.',
      code: 'SUGGEST_UPSTREAM_ERROR',
      details: message,
    });
  }
});

// POST /api/rephrase — Full-song aware rephrasing
app.post('/api/rephrase', async (req: Request, res: Response) => {
  if (!aiClient) {
    res.status(503).json({
      error: 'Rephrasing requires GEMINI_API_KEY in Settings > Secrets.',
      code: 'REPHRASE_NOT_CONFIGURED',
    });
    return;
  }

  const body = req.body ?? {};
  const line = typeof body.line === 'string' ? body.line.trim() : '';
  if (!line) {
    res.status(400).json({ error: 'Write a bar first to rephrase it.', code: 'EMPTY_LINE' });
    return;
  }

  const delivery = parseDelivery(body.delivery);
  const allBars = parseStringArray(body.allBars ?? body.recentBars, 40, 180);
  const overrides = sanitizeOverrides(body.overrides);

  const originalAnalysis = analyzePhrase(line, lexiconIndex.raw, overrides);
  const originalSyllables = originalAnalysis?.variants[0]?.syllables ?? null;

  const rephraseKey = [
    line.toLowerCase(),
    delivery,
    allBars.join('|'),
    JSON.stringify(overrides),
  ].join('::');

  const cachedRephrase = getCached(rephraseCache, rephraseKey);
  if (cachedRephrase) {
    res.json(cachedRephrase);
    return;
  }

  const prompt = [
    allBars.length > 0
      ? `Song:\n${allBars.slice(-10).map((b, i) => `${i + 1}. ${b}`).join('\n')}`
      : '',
    `Bar: "${line}" | Feel: ${delivery}`,
    'Return 4 cleaner spoken rewrites as JSON {text, note (2-4 words)}.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const interaction = await aiClient.interactions.create({
      model: GEMINI_MODEL,
      system_instruction:
        'Ghostwriter focused on natural spoken delivery. Keep every rewrite authentic and faithful to the song. Output strict JSON.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  note: { type: 'string' },
                },
                required: ['text', 'note'],
              },
            },
          },
          required: ['options'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as { options?: unknown };
    const rawOpts = Array.isArray(parsed.options) ? parsed.options : [];

    const originalPaint = paintPhraseSyllables(line, lexiconIndex.raw, overrides);
    const options: RephrasedBar[] = rawOpts
      .filter((item): item is { text?: unknown; note?: unknown } => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        text: typeof item.text === 'string' ? cleanLine(item.text) : '',
        note: typeof item.note === 'string' ? item.note.trim().slice(0, 48) : '',
      }))
      .filter((item) => item.text.length > 0 && item.text.toLowerCase() !== line.toLowerCase())
      .slice(0, 4)
      .map(({ text, note }) => {
        const analysis = analyzePhrase(text, lexiconIndex.raw, overrides);
        const primary = analysis?.variants[0] ?? null;
        const p = paintPhraseSyllables(text, lexiconIndex.raw, overrides);
        const echo = computeVowelEchoOverlap(originalPaint.painted, p.painted);
        return {
          text,
          note: note || 'alternate phrasing',
          syllables: primary ? primary.syllables : p.syllables,
          stress: primary ? primary.stress : '',
          tail: primary ? primary.tail.join(' ') : '',
          verified: Boolean(analysis && analysis.missingWords.length === 0),
          painted: p.painted,
          echoCount: echo.count,
        };
      });

    const payload: RephraseResponse = {
      version: APP_VERSION,
      model: GEMINI_MODEL,
      original: line,
      originalSyllables,
      delivery,
      painted: originalPaint.painted,
      options,
    };
    setCached(rephraseCache, rephraseKey, payload);
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to rephrase right now.';
    console.error('[api/rephrase]', message);
    res.status(502).json({
      error: 'Could not reach the rephrase service right now.',
      code: 'REPHRASE_UPSTREAM_ERROR',
      details: message,
    });
  }
});

// POST /api/analyze
app.post('/api/analyze', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const bar = typeof body.bar === 'string' ? body.bar.trim() : '';
  if (!bar) {
    res.status(400).json({ error: 'Provide a bar to analyze.', code: 'EMPTY_BAR' });
    return;
  }

  const barWords = tokenizePhrase(bar);
  if (!barWords.length) {
    res.status(400).json({ error: 'No analyzable words found.', code: 'NO_WORDS' });
    return;
  }
  if (barWords.length > 12) {
    res.status(400).json({
      error: `This bar has ${barWords.length} words. Keep active bars to 12 words or fewer.`,
      code: 'BAR_TOO_LONG',
    });
    return;
  }

  const windowSize = clampInt(body.window, 3, 1, 5);
  const overrides = sanitizeOverrides(body.overrides);
  const targetPhrase = barWords.slice(-windowSize).join(' ');
  const analysis = analyzePhrase(targetPhrase, lexiconIndex.raw, overrides);

  if (!analysis) {
    res.status(400).json({ error: 'Unable to tokenize phrase window.', code: 'TOKENIZE_FAILED' });
    return;
  }

  const primary = analysis.variants[0] ?? null;
  const payload: AnalyzeResponse = {
    version: APP_VERSION,
    bar,
    barWordCount: barWords.length,
    window: windowSize,
    phrase: analysis.phrase,
    words: analysis.words,
    missingWords: analysis.missingWords,
    syllables: primary ? primary.syllables : null,
    stress: primary ? primary.stress : '',
    phonemes: primary ? primary.phones.join(' ') : '',
    tail: primary ? primary.tail.join(' ') : '',
    variantCount: analysis.variants.length,
    variants: analysis.variants.slice(0, 12),
    wordBreakdown: analysis.wordBreakdown,
    warning: analysis.missingWords.length
      ? `Missing from CMUdict: ${analysis.missingWords.join(', ')}.`
      : undefined,
  };

  res.json(payload);
});

// POST /api/pronounce
app.post('/api/pronounce', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    res.status(400).json({ error: 'Enter a word or phrase to look up.', code: 'EMPTY_TEXT' });
    return;
  }
  if (text.length > 160) {
    res.status(400).json({ error: 'Input is too long (maximum 160 characters).', code: 'TEXT_TOO_LONG' });
    return;
  }

  const overrides = sanitizeOverrides(body.overrides);
  const analysis = analyzePhrase(text, lexiconIndex.raw, overrides);
  if (!analysis) {
    res.status(400).json({ error: 'No recognizable words in input.', code: 'NO_WORDS' });
    return;
  }

  const primary = analysis.variants[0] ?? null;
  const payload: PronounceResponse = {
    version: APP_VERSION,
    input: text,
    words: analysis.wordBreakdown,
    missingWords: analysis.missingWords,
    combined: primary
      ? {
          syllables: primary.syllables,
          stress: primary.stress,
          phonemes: primary.phones.join(' '),
          tail: primary.tail.join(' '),
          variantCount: analysis.variants.length,
        }
      : null,
  };

  res.json(payload);
});

// POST /api/rhymes
app.post('/api/rhymes', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const rawPhrase = typeof body.phrase === 'string' ? body.phrase.trim() : '';
  if (!rawPhrase) {
    res.status(400).json({ error: 'Provide a phrase to match rhymes against.', code: 'EMPTY_PHRASE' });
    return;
  }
  if (rawPhrase.length > 160) {
    res.status(400).json({ error: 'Phrase is too long (maximum 160 characters).', code: 'PHRASE_TOO_LONG' });
    return;
  }

  const windowSize = clampInt(body.window, 3, 1, 5);
  const maxResults = clampInt(body.maxResults, 10, 1, 50);
  const tone = parseTonality(body.tone);
  const mode = parseMode(body.mode);
  const source = parseSource(body.source);
  const customPhrases = parseStringArray(body.customPhrases, 200, 120);
  const overrides = sanitizeOverrides(body.overrides);

  const phraseWords = tokenizePhrase(rawPhrase).slice(-windowSize);
  const effectivePhrase = phraseWords.join(' ');
  const analysis = analyzePhrase(effectivePhrase, lexiconIndex.raw, overrides);

  if (!analysis) {
    res.status(400).json({ error: 'No analyzable words in phrase.', code: 'NO_WORDS' });
    return;
  }

  if (analysis.missingWords.length > 0) {
    const emptyPayload: RhymesResponse = {
      version: APP_VERSION,
      query: { phrase: effectivePhrase, window: windowSize, tone, mode, source, maxResults },
      target: null,
      missingWords: analysis.missingWords,
      scannedCandidates: 0,
      totalMatches: 0,
      matches: [],
      countsByKind: {},
    };
    res.json(emptyPayload);
    return;
  }

  const fullBar = typeof body.fullBar === 'string' ? body.fullBar.trim() : '';
  const fullBarWords = fullBar ? tokenizePhrase(fullBar) : phraseWords;

  const search = findRhymes(lexiconIndex, {
    targetAnalysis: analysis,
    fullBarWords,
    tone,
    mode,
    source,
    maxResults,
    customPhrases,
    overrides,
  });

  const palette = buildRhymePalette(lexiconIndex, analysis, overrides, customPhrases);
  const primary = analysis.variants[0];
  const payload: RhymesResponse = {
    version: APP_VERSION,
    query: { phrase: effectivePhrase, window: windowSize, tone, mode, source, maxResults },
    target: {
      syllables: primary.syllables,
      stress: primary.stress,
      phonemes: primary.phones.join(' '),
      tail: primary.tail.join(' '),
      variantCount: analysis.variants.length,
    },
    missingWords: [],
    scannedCandidates: search.scannedCandidates,
    totalMatches: search.totalMatches,
    matches: search.matches,
    countsByKind: search.countsByKind,
    palette,
  };

  res.json(payload);
});

// Unknown /api routes return structured JSON 404
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({
    error: 'API route not found. See GET /api/docs for available endpoints.',
    code: 'ROUTE_NOT_FOUND',
  });
});

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Rhyme Studio v${APP_VERSION} running on http://0.0.0.0:${PORT} (${lexiconIndex.entryCount.toLocaleString()} CMUdict words, ${lexiconIndex.slantTailBuckets.toLocaleString()} slant buckets)`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Rhyme Studio server:', err);
  process.exit(1);
});
