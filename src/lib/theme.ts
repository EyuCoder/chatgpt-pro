import { createStore } from './store';

type Theme = 'light' | 'dark';
const KEY = 'omnichat.theme';

const initial = (): Theme => {
  const saved = localStorage.getItem(KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const theme = createStore<Theme>(initial());

export const applyTheme = () => {
  document.documentElement.dataset.theme = theme.get();
};

export function toggleTheme() {
  theme.set(theme.get() === 'dark' ? 'light' : 'dark');
  localStorage.setItem(KEY, theme.get());
  applyTheme();
}
