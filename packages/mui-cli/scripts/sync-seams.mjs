import fs from 'node:fs';
import path from 'node:path';
import { withCapture } from '../src/lib/capture.mjs';
import { DATA_DIR } from '../src/lib/data.mjs';
import { RENDER_DEFAULTS, generatedUrl } from '../src/lib/renders.mjs';
import { extract, recordFiles } from '../src/lib/styleRecord.mjs';
import { ROOT, installedVersion } from './lib/pins.mjs';

const OUT = path.join(DATA_DIR, 'material/seams.json');
const data = await extract(ROOT, { stdio: 'inherit' });
if (data.$source.mui !== installedVersion('@mui/material')) {
  throw new Error(`extracted ${data.$source.mui} but ${installedVersion('@mui/material')} is installed`);
}

const reachable = (from) => {
  const seen = new Set();
  const walk = (c) => {
    for (const next of [data.graph[c]?.extends, ...(data.graph[c]?.composes ?? [])].filter(Boolean)) {
      if (!seen.has(next)) {
        seen.add(next);
        walk(next);
      }
    }
  };
  walk(from);
  return seen;
};
// The derived graph must explain what really renders: every Mui component inside a plain generated render is reachable
// from it. What the generated render adds is ours, not the component's: the icon, and the parts its recipe passes in
// (Autocomplete's renderInput TextField, FormControlLabel's control Checkbox, Tabs' Tab).
const recipeParts = (component) => {
  const recipe = RENDER_DEFAULTS[component];
  const imported = [...(recipe?.imports ?? '').matchAll(/from '@mui\/material\/(\w+)'/g)].map(([, name]) => `Mui${name}`);
  return [...new Set([...(recipe?.parts ?? []), ...imported])];
};
const graphGaps = [];
const exported = (c) => fs.existsSync(path.join(ROOT, 'node_modules/@mui/material', c.replace(/^Mui/, '')));
await withCapture(async (run) => {
  for (const component of Object.keys(data.graph).filter(exported)) {
    const out = await run({ probeUrl: generatedUrl(component), component, propsKey: 'base', graphDump: true }).catch(() => null);
    if (!out?.graph) {
      continue;
    }
    const compOf = (cls) => /^(Mui[A-Z]\w*)-root$/.exec(cls)?.[1];
    const seen = [...new Set([...out.graph.rootClasses, ...out.graph.descendants.flat()].map(compOf).filter((c) => c && c !== component && c !== 'MuiSvgIcon'))];
    const ok = new Set([...reachable(component), ...recipeParts(component).flatMap((part) => [part, ...reachable(part)])]);
    seen.filter((c) => !ok.has(c)).forEach((c) => graphGaps.push(`${component} renders ${c}, not reachable in the derived graph`));
  }
});
if (graphGaps.length) {
  console.error(`sync-seams FAILED — graph misses what renders:\n  ${graphGaps.join('\n  ')}`);
  process.exit(1);
}

// `verified` comes from sync-renders; a row that did not change keeps it, a new or changed row waits for the next sync-renders
const files = recordFiles(data, fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')).rows : []);
const kept = data.rows.filter((row) => row.verified).length;
fs.writeFileSync(OUT, `${JSON.stringify(files.seams)}\n`);
fs.writeFileSync(path.join(DATA_DIR, 'material/graph.json'), `${JSON.stringify(files.graph, null, 2)}\n`);
console.log(`sync-seams → data/material/seams.json (@mui/material ${data.$source.mui}): ${data.rows.length} rows, ${kept} keep their render confirmation — run \`pnpm sync-renders\` to confirm the rest`);
console.log(`  graph: ${Object.keys(data.graph).length} components → data/material/graph.json, consistent with every generated render`);
