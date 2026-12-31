import { inject, type BeforeSendEvent } from '@vercel/analytics';

/** Counts a visit once, without the chat id that the address carries. */
export function visitOnly() {
  let counted = false;
  return (event: BeforeSendEvent): BeforeSendEvent | null => {
    if (event.type !== 'pageview' || counted) return null;
    counted = true;
    return { ...event, url: `${new URL(event.url).origin}/` };
  };
}

export function startAnalytics() {
  // Set by Vercel at build time, so other hosts and local builds never load it.
  if (import.meta.env.VITE_VERCEL_ENV) inject({ mode: 'production', beforeSend: visitOnly() });
}
