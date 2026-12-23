import { API_VERSION, APP_VERSION, DELIVERY_STYLES, TONALITIES } from '../shared/types.ts';

export function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Rhyme Studio API',
      version: APP_VERSION,
      description:
        'Context-aware ghostwriter and phonetic rhyme API backed by a 124,082-word CMU Pronouncing Dictionary (exact, consonant-class slant, vowel-suffix, and assonance indexes) plus full song-arc tracking for stories, hooks, refrains, and callbacks.',
    },
    servers: [
      {
        url: baseUrl || '/',
        description: 'Current Rhyme Studio server',
      },
    ],
    tags: [
      { name: 'Ghostwriter', description: 'Full-song aware next-bar generation, hooks, callbacks, and spoken rephrasing.' },
      { name: 'Phonetics', description: 'Multi-bucket CMUdict rhyme dictionary, analysis, and pronunciation lookup.' },
      { name: 'System', description: 'Health status, version info, and OpenAPI schema.' },
    ],
    paths: {
      '/api/suggest': {
        post: {
          tags: ['Ghostwriter'],
          summary: 'Suggest story-aware next bars, hooks, repeats, and callbacks',
          description:
            'Analyzes the entire selected song overhead to detect song phase, CMUdict rhyme scheme, syllable cadence, recurring motifs, and pinned hooks. Pulls real exact, consonant-class slant, and assonance rhyme palettes from CMUdict before asking Gemini (gemini-3.5-flash-lite) for 5 spoken, story-driven next bars tagged by role (story, hook, repeat, callback, bridge).',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['line'],
                  properties: {
                    line: { type: 'string', example: 'Left the porch light on just in case you swung by' },
                    allBars: { type: 'array', items: { type: 'string' }, description: 'Every selected bar overhead for full story & rhyme-scheme awareness.' },
                    pinnedHooks: { type: 'array', items: { type: 'string' }, description: 'Lines the writer pinned as hooks/refrains to weave back in.' },
                    delivery: { type: 'string', enum: DELIVERY_STYLES, default: 'Natural' },
                    customPhrases: { type: 'array', items: { type: 'string' } },
                    overrides: {
                      type: 'object',
                      additionalProperties: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Role-tagged verified bars plus song-arc metadata and CMUdict rhyme palette.' },
            '400': { description: 'Missing or empty line.' },
            '502': { description: 'Upstream generation error.' },
          },
        },
      },
      '/api/rephrase': {
        post: {
          tags: ['Ghostwriter'],
          summary: 'Say the same bar cleaner, sharper, or more naturally',
          description:
            'Rewrites the writer\'s active bar 4 different ways focused on spoken cadence, breath, and meaning across the surrounding song.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['line'],
                  properties: {
                    line: { type: 'string', example: 'I tried to tell you I was feeling tired of waiting' },
                    delivery: { type: 'string', enum: DELIVERY_STYLES, default: 'Natural' },
                    allBars: { type: 'array', items: { type: 'string' } },
                    overrides: {
                      type: 'object',
                      additionalProperties: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Four alternative phrasings with spoken notes and syllable counts.' },
            '400': { description: 'Missing or empty line.' },
            '502': { description: 'Upstream generation error.' },
            '503': { description: 'GEMINI_API_KEY is not configured.' },
          },
        },
      },
      '/api/rhymes': {
        post: {
          tags: ['Phonetics'],
          summary: 'Multi-index CMUdict rhyme dictionary search',
          description:
            'Searches exact, consonant-class slant, vowel-suffix, assonance, starter phrase, and custom phrase banks. Also returns a compact grouped palette.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['phrase'],
                  properties: {
                    phrase: { type: 'string', example: 'keep the peace' },
                    window: { type: 'integer', minimum: 1, maximum: 5, default: 3 },
                    tone: { type: 'string', enum: TONALITIES, default: 'Conversational' },
                    mode: { type: 'string', enum: ['end', 'internal', 'assonance'], default: 'end' },
                    source: { type: 'string', enum: ['all', 'phrases', 'words'], default: 'all' },
                    maxResults: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
                    customPhrases: { type: 'array', items: { type: 'string' } },
                    overrides: {
                      type: 'object',
                      additionalProperties: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Verified rhyme matches and grouped exact/slant/assonance palette.' },
            '400': { description: 'Invalid request body.' },
          },
        },
      },
      '/api/analyze': {
        post: {
          tags: ['Phonetics'],
          summary: 'Analyze trailing phrase window',
          description:
            'Extracts the trailing 2–5 word window from a bar and computes CMUdict syllable count, stress pattern, and rhyme tail.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['bar'],
                  properties: {
                    bar: { type: 'string', example: 'I kept it quiet just to keep the peace' },
                    window: { type: 'integer', minimum: 1, maximum: 5, default: 3 },
                    overrides: {
                      type: 'object',
                      additionalProperties: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Detailed phonetic breakdown.' },
            '400': { description: 'Invalid input or bar exceeds 12 words.' },
          },
        },
      },
      '/api/pronounce': {
        post: {
          tags: ['Phonetics'],
          summary: 'Look up ARPAbet pronunciation for any word or phrase',
          description:
            'Returns CMUdict pronunciations (overrides applied first), syllable count, stress pattern, and rhyme tail.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['text'],
                  properties: {
                    text: { type: 'string', example: 'keep the peace' },
                    overrides: {
                      type: 'object',
                      additionalProperties: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Per-word and combined pronunciation breakdown.' },
            '400': { description: 'Empty text input.' },
          },
        },
      },
      '/api/paint': {
        post: {
          tags: ['Phonetics'],
          summary: 'Paint syllables by ARPAbet vowel sound across a line or batch of bars',
          description:
            'Splits any phrase or batch of song bars into syllable chunks aligned to their CMUdict ARPAbet vowel codes so the studio can paint internal echoes and assonance across the entire message.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    text: { type: 'string', example: 'scam a stranger' },
                    items: { type: 'array', items: { type: 'string' }, description: 'Optional batch of overhead song bars to paint together.' },
                    overrides: {
                      type: 'object',
                      additionalProperties: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Painted syllable tokens, sound map summary, and optional batch items.' },
            '400': { description: 'Missing text and items.' },
          },
        },
      },
      '/api/random': {
        get: {
          tags: ['Phonetics'],
          summary: 'Random songwriting starter phrase with painted syllables',
          description: 'Returns a random curated phrase and its CMUdict painted vowel tiles.',
          responses: { '200': { description: 'Random phrase and painted syllables.' } },
        },
      },
      '/api/seed': {
        get: {
          tags: ['System'],
          summary: 'Delivery styles, tonalities, and starter phrase bank',
          description: 'Returns supported delivery styles, tonalities, and curated multiword starter phrases.',
          responses: { '200': { description: 'Seed metadata payload.' } },
        },
      },
      '/api/health': {
        get: {
          tags: ['System'],
          summary: 'Service health and version metadata',
          description: 'Returns app version, API version, CMUdict index counts (including slant-class buckets), and model readiness.',
          responses: {
            '200': {
              description: 'Healthy server status',
              content: {
                'application/json': {
                  example: {
                    status: 'ok',
                    product: 'Rhyme Studio',
                    version: APP_VERSION,
                    apiVersion: API_VERSION,
                    lexicon: {
                      source: 'CMU Pronouncing Dictionary',
                      entries: 124082,
                      exactTailBuckets: 49751,
                      slantTailBuckets: 19400,
                      vowelTailBuckets: 1392,
                      seedPhrases: 129,
                    },
                    discovery: {
                      provider: 'Gemini Interactions API',
                      model: 'gemini-3.5-flash-lite',
                      configured: true,
                    },
                    uptimeSeconds: 10,
                  },
                },
              },
            },
          },
        },
      },
      '/api/docs': {
        get: {
          tags: ['System'],
          summary: 'OpenAPI 3.0.3 JSON specification',
          description: 'Returns this machine-readable OpenAPI 3.0.3 specification.',
          responses: { '200': { description: 'OpenAPI JSON document.' } },
        },
      },
    },
  };
}
