import type {
  DeliveryStyle,
  HealthResponse,
  PaintResponse,
  PronounceResponse,
  PronunciationOverrides,
  RandomSparkResponse,
  RephraseResponse,
  RhymesResponse,
  SuggestResponse,
} from '../../shared/types.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: string;

  constructor(message: string, status: number, code = 'API_ERROR', details?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errObj = (data ?? {}) as { error?: string; code?: string; details?: string };
    throw new ApiError(
      errObj.error || `Request failed with status ${res.status}`,
      res.status,
      errObj.code || 'HTTP_ERROR',
      errObj.details,
    );
  }

  return data as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health');
}

export function fetchOpenApiDoc(): Promise<Record<string, unknown>> {
  return requestJson<Record<string, unknown>>('/api/docs');
}

export function fetchNextBars(
  params: {
    line: string;
    delivery: DeliveryStyle;
    allBars?: string[];
    pinnedHooks?: string[];
    customPhrases?: string[];
    overrides: PronunciationOverrides;
  },
  signal?: AbortSignal,
): Promise<SuggestResponse> {
  return requestJson<SuggestResponse>('/api/suggest', {
    method: 'POST',
    body: JSON.stringify(params),
    signal,
  });
}

export function fetchRephrases(
  params: {
    line: string;
    delivery: DeliveryStyle;
    allBars?: string[];
    overrides: PronunciationOverrides;
  },
  signal?: AbortSignal,
): Promise<RephraseResponse> {
  return requestJson<RephraseResponse>('/api/rephrase', {
    method: 'POST',
    body: JSON.stringify(params),
    signal,
  });
}

export function fetchQuickRhymes(
  params: {
    phrase: string;
    overrides: PronunciationOverrides;
  },
  signal?: AbortSignal,
): Promise<RhymesResponse> {
  return requestJson<RhymesResponse>('/api/rhymes', {
    method: 'POST',
    body: JSON.stringify({
      phrase: params.phrase,
      window: 2,
      tone: 'Conversational',
      mode: 'end',
      source: 'phrases',
      maxResults: 6,
      overrides: params.overrides,
    }),
    signal,
  });
}

export function fetchPaint(
  params: {
    text: string;
    items?: string[];
    overrides: PronunciationOverrides;
  },
  signal?: AbortSignal,
): Promise<PaintResponse> {
  return requestJson<PaintResponse>('/api/paint', {
    method: 'POST',
    body: JSON.stringify(params),
    signal,
  });
}

export function fetchRandomSpark(): Promise<RandomSparkResponse> {
  return requestJson<RandomSparkResponse>('/api/random');
}

export function lookupPronunciation(params: {
  text: string;
  overrides: PronunciationOverrides;
}): Promise<PronounceResponse> {
  return requestJson<PronounceResponse>('/api/pronounce', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function runEndpointProbe(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{
  status: number;
  durationMs: number;
  data: unknown;
}> {
  const start = performance.now();
  return fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  }).then(async (res) => {
    const durationMs = Math.round(performance.now() - start);
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = { raw: await res.text() };
    }
    return { status: res.status, durationMs, data };
  });
}
