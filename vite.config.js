import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

/** Serves the design system as `virtual:ds.css`: its tokens as CSS variables, then its component styles as published. */
function designSystem() {
  const id = 'virtual:ds.css', out = '\0' + id;
  return {
    name: 'medigate-design-system',
    resolveId: (x) => (x === id ? out : null),
    load(x) {
      if (x !== out) return null;
      const T = JSON.parse(read('./ds/tokens.json')), theme = T.color.themes[0].id;
      const vars = [
        ...[T.color, T.shadow].flatMap((g) => g.tokens.map((t) => [t.name, t.value[theme]])),
        ...[T.spacing, T.radius].flatMap((g) => g.tokens.map((t) => [t.name, t.value])),
        ...Object.entries(T.type.families).map(([k, v]) => ['font-' + k, v]),
      ];
      // The published file loads its fonts from Google. Ours are bundled (src/ui/fonts.css), so they also work offline.
      return `:root{${vars.map(([k, v]) => `--${k}:${v}`).join(';')}}\n${read('./ds/bundle.css').replace(/^@import[^\n]+\n/, '')}`;
    },
  };
}

// Relative paths plus `#/` routes work at any address, including https://<name>.github.io/<repository>/.
// The build is one self-contained index.html, so it also opens with a double-click.
export default defineConfig({ base: './', plugins: [designSystem(), react(), viteSingleFile()], server: { port: 4173 }, preview: { port: 4173 } });
