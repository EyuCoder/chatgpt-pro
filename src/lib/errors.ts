/** Turns a provider or network failure into something the user can act on. */
export function explainError(error: unknown, provider: string): string {
  const e = unwrap(error);
  const status = typeof e?.statusCode === 'number' ? e.statusCode : undefined;
  const detail = typeof e?.message === 'string' ? e.message.slice(0, 400) : '';
  switch (status) {
    case 401:
      return `${provider} rejected the key. Check it in Keys.`;
    case 402:
      return `${provider} says this account is out of credit. Add credit there, then try again.`;
    case 403:
      return `This key isn't allowed to use this model. ${detail}`.trim();
    case 404:
      return `${provider} couldn't find this model. It may be retired, or not available to your key.`;
    case 429:
      return `${provider} is limiting requests, or your quota is used up. ${detail}`.trim();
  }
  if (status && status >= 500) return `${provider} is having trouble (error ${status}). Try again shortly.`;
  if (/failed to fetch|networkerror|load failed|cannot connect/i.test(detail)) {
    return `Couldn't reach ${provider}. Check your connection. For a custom endpoint, make sure it is running and allows requests from this site (CORS).`;
  }
  return detail || `${provider} returned an unknown error.`;
}

type Loose = { statusCode?: unknown; message?: unknown; lastError?: unknown; cause?: unknown } | undefined;

// The SDK wraps the final failure in a retry error.
function unwrap(error: unknown): Loose {
  if (typeof error === 'string') return { message: error };
  if (!error || typeof error !== 'object') return undefined;
  const e = error as NonNullable<Loose>;
  return e.lastError ? unwrap(e.lastError) : e;
}

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}
