import { expect, it } from 'vitest';
import { visitOnly } from '../src/lib/analytics';

it('counts one visit and never sends a chat id', () => {
  const send = visitOnly();
  expect(send({ type: 'pageview', url: 'https://omni.eyucoder.com/?a=secret#9f536dc7-chat' })).toEqual({ type: 'pageview', url: 'https://omni.eyucoder.com/' });
  expect(send({ type: 'pageview', url: 'https://omni.eyucoder.com/#another-chat' })).toBeNull();
});
