import { createStore } from './store';

const KEY = 'omnichat.instructions';

export const instructions = createStore(typeof localStorage === 'undefined' ? '' : (localStorage.getItem(KEY) ?? ''));

export function saveInstructions(text: string) {
  localStorage.setItem(KEY, text);
  instructions.set(text);
}
