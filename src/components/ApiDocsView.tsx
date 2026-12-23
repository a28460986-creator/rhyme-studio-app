import { useEffect, useState } from 'react';
import { Copy, Download, Loader2, Play } from 'lucide-react';
import { fetchOpenApiDoc, runEndpointProbe } from '../lib/api.ts';
import type { HealthResponse } from '../../shared/types.ts';

interface ApiDocsViewProps {
  health: HealthResponse | null;
  onCopy: (text: string, label?: string) => void;
}

interface RouteExample {
  method: 'GET' | 'POST';
  path: string;
  summary: string;
  body?: Record<string, unknown>;
}

const ROUTE_EXAMPLES: RouteExample[] = [
  {
    method: 'POST',
    path: '/api/suggest',
    summary: 'Generate 5 context-aware next bars (story, hook, repeat, callback, bridge) verified by CMUdict.',
    body: {
      line: 'I kept it quiet just to keep the peace',
      delivery: 'Natural',
      allBars: [
        'Late night driving with the dashboard low',
        'Two missed calls and nowhere left to go',
        'I kept it quiet just to keep the peace',
      ],
      pinnedHooks: ['Two missed calls and nowhere left to go'],
    },
  },
  {
    method: 'POST',
    path: '/api/rephrase',
    summary: 'Rewrite a bar 4 cleaner, sharper ways using full song context.',
    body: {
      line: 'I tried to tell you I was feeling tired of waiting',
      delivery: 'Direct',
      allBars: ['Late night driving with the dashboard low'],
    },
  },
  {
    method: 'POST',
    path: '/api/analyze',
    summary: 'Extract trailing phrase window, syllable count, stress pattern, and rhyme tail.',
    body: {
      bar: 'I kept it quiet just to keep the peace',
      window: 3,
    },
  },
  {
    method: 'POST',
    path: '/api/rhymes',
    summary: 'Search CMUdict exact, consonant-class slant, and vowel indexes plus phrase banks.',
    body: {
      phrase: 'keep the peace',
      window: 3,
      tone: 'Conversational',
      mode: 'end',
      source: 'phrases',
      maxResults: 6,
    },
  },
  {
    method: 'POST',
    path: '/api/pronounce',
    summary: 'Look up ARPAbet pronunciations for any word or phrase.',
    body: {
      text: 'keep the peace',
    },
  },
  {
    method: 'POST',
    path: '/api/paint',
    summary: 'Paint syllables by CMUdict vowel sound across any line or batch of bars.',
    body: {
      text: 'scam a stranger',
    },
  },
  {
    method: 'GET',
    path: '/api/random',
    summary: 'Return a random painted starter phrase.',
  },
  {
    method: 'GET',
    path: '/api/health',
    summary: 'App version, API version, CMUdict index counts, and model status.',
  },
  {
    method: 'GET',
    path: '/api/seed',
    summary: 'Delivery styles, tonalities, and curated starter phrases.',
  },
  {
    method: 'GET',
    path: '/api/docs',
    summary: 'Machine-readable OpenAPI 3.0.3 JSON specification.',
  },
];

interface OpenApiOperation {
  summary?: string;
  description?: string;
  requestBody?: {
    content?: {
      'application/json'?: {
        schema?: {
          required?: string[];
          properties?: Record<
            string,
            { type?: string; description?: string; default?: unknown; enum?: string[] }
          >;
        };
      };
    };
  };
}

export function ApiDocsView({ health, onCopy }: ApiDocsViewProps) {
  const [spec, setSpec] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeProbe, setActiveProbe] = useState<string | null>(null);
  const [probeResults, setProbeResults] = useState<
    Record<string, { status: number; durationMs: number; data: unknown }>
  >({});

  useEffect(() => {
    let active = true;
    fetchOpenApiDoc()
      .then((doc) => {
        if (active) setSpec(doc);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load OpenAPI spec.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleTest = async (route: RouteExample) => {
    const key = `${route.method} ${route.path}`;
    setActiveProbe(key);
    try {
      const result = await runEndpointProbe(route.method, route.path, route.body);
      setProbeResults((prev) => ({ ...prev, [key]: result }));
    } finally {
      setActiveProbe(null);
    }
  };

  const handleDownloadSpec = () => {
    if (!spec) return;
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rhyme-studio-openapi-v${health?.version ?? '1.0.9'}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const buildCurl = (route: RouteExample) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    if (route.method === 'GET') return `curl ${origin}${route.path}`;
    return `curl -X POST ${origin}${route.path} \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(route.body ?? {})}'`;
  };

  const pathsObj = (spec?.paths ?? {}) as Record<string, Record<string, OpenApiOperation>>;
  const infoObj = (spec?.info ?? {}) as { version?: string; description?: string };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-line pb-6">
        <div className="max-w-2xl">
          <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
            API reference
          </h1>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">
            {infoObj.description || 'OpenAPI 3.0.3 documentation for all Rhyme Studio routes.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadSpec}
          disabled={!spec}
          className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-line-strong disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download OpenAPI JSON
        </button>
      </div>

      {health && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-muted tabular-nums">
          <span>
            Version <strong className="text-ink font-mono">v{health.version}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            API <strong className="text-ink font-mono">{health.apiVersion}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            CMUdict <strong className="text-ink font-mono">{health.lexicon.entries.toLocaleString()}</strong> words
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Model{' '}
            <strong className="text-ink font-mono">
              {health.discovery.configured ? health.discovery.model : 'not configured'}
            </strong>
          </span>
        </div>
      )}

      {loading ? (
        <div className="py-12 flex items-center gap-3 text-sm text-ink-muted">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          Loading OpenAPI specification…
        </div>
      ) : error ? (
        <p className="text-sm text-partial">{error}</p>
      ) : (
        <div className="divide-y divide-line border-t border-line">
          {ROUTE_EXAMPLES.map((route) => {
            const key = `${route.method} ${route.path}`;
            const op = pathsObj[route.path]?.[route.method.toLowerCase()];
            const props = op?.requestBody?.content?.['application/json']?.schema?.properties ?? {};
            const requiredFields = new Set(
              op?.requestBody?.content?.['application/json']?.schema?.required ?? [],
            );
            const probe = probeResults[key];
            const isTesting = activeProbe === key;

            return (
              <section key={key} className="py-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-3 min-w-0">
                    <span
                      className={`font-mono text-xs font-semibold ${
                        route.method === 'POST' ? 'text-multi' : 'text-near'
                      }`}
                    >
                      {route.method}
                    </span>
                    <code className="font-mono text-base text-ink">{route.path}</code>
                    <span className="text-sm text-ink-muted">{op?.summary || route.summary}</span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCopy(buildCurl(route), 'Copied cURL command')}
                      className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-surface border border-line text-xs text-ink-muted hover:text-ink whitespace-nowrap cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      cURL
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTest(route)}
                      disabled={isTesting}
                      className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-surface-elevated border border-line text-xs font-medium text-ink hover:border-accent disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      {isTesting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      Test
                    </button>
                  </div>
                </div>

                {op?.description && (
                  <p className="text-sm text-ink-muted max-w-3xl leading-relaxed">{op.description}</p>
                )}

                {Object.keys(props).length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-line text-ink-subtle">
                          <th className="py-2 pr-4 font-medium">Field</th>
                          <th className="py-2 pr-4 font-medium">Type</th>
                          <th className="py-2 pr-4 font-medium">Required</th>
                          <th className="py-2 font-medium">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60">
                        {Object.entries(props).map(([name, def]) => (
                          <tr key={name}>
                            <td className="py-2 pr-4 font-mono text-ink whitespace-nowrap">{name}</td>
                            <td className="py-2 pr-4 font-mono text-ink-muted whitespace-nowrap">
                              {def.enum ? def.enum.join(' | ') : def.type || 'any'}
                            </td>
                            <td className="py-2 pr-4 text-ink-muted whitespace-nowrap">
                              {requiredFields.has(name) ? 'Yes' : 'No'}
                            </td>
                            <td className="py-2 text-ink-subtle">
                              {def.default !== undefined
                                ? `Default: ${JSON.stringify(def.default)}`
                                : def.description || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {probe && (
                  <div className="rounded-lg bg-surface border border-line p-4 space-y-2">
                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      <span
                        className={`font-mono font-semibold ${
                          probe.status < 400 ? 'text-near' : 'text-partial'
                        }`}
                      >
                        HTTP {probe.status}
                      </span>
                      <span className="text-ink-subtle">{probe.durationMs} ms</span>
                    </div>
                    <pre className="font-mono text-[11px] text-ink-muted overflow-x-auto max-h-64 leading-relaxed">
                      {JSON.stringify(probe.data, null, 2)}
                    </pre>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
