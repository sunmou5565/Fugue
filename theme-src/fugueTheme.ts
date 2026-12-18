import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

const cjkFallbacks =
  '"Microsoft YaHei UI", "Microsoft YaHei", "Source Han Sans SC", "Noto Sans SC", sans-serif';

export const fugueTheme = defineTheme({
  name: 'fugue',
  extends: neutralTheme,
  typography: {
    scale: { base: 13, ratio: 1.15 },
    body: { family: 'LXGW 975 Hei SC', fallbacks: cjkFallbacks },
    heading: {
      family: 'LXGW 975 Hei SC',
      fallbacks: cjkFallbacks,
      weight: 'medium',
      weights: { 1: 'medium', 2: 'medium', 3: 'medium', 4: 'medium', 5: 'medium', 6: 'medium' },
    },
    code: { family: 'Cascadia Code', fallbacks: 'Consolas, "Courier New", monospace' },
  },
  tokens: {
    '--font-weight-normal': '300',
    '--font-weight-medium': '400',
    '--font-weight-semibold': '500',
  },
});
