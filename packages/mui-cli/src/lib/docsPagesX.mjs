/**
 * @file MUI X docs demos as one catalog per product: { url, features, page(feature), all }, read from a mui-x clone's
 * docs/data/<product> source or from the CLI's copy. Features, sections and plans follow scripts/sync-demos-x.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { checkoutDemo, clean, pageDemos } from './docsPages.mjs';
import { xAllDemos, xDemosFor, xProduct } from './demosX.mjs';

const TIER_RANK = { community: 0, pro: 1, premium: 2 };

const tidy = (text) => clean(text).replace(/_/g, '');

const tierOf = (source) => {
  let rank = 0;
  for (const [, mod] of source.matchAll(/(?:from|import)\s+'(@mui\/x-[\w-]+?)(?:\/[^']*)?'/g)) {
    rank = Math.max(rank, /-premium$/.test(mod) ? 2 : /-pro$/.test(mod) ? 1 : 0);
  }
  return ['community', 'pro', 'premium'][rank];
};

const planRange = (plans) => [...new Set(plans)].sort((a, b) => TIER_RANK[a] - TIER_RANK[b]).join(',') || 'community';

/** A sub-page's H1, product prefix stripped: the section prefix of its demos. */
const pageTitle = (md, product) => {
  const title = /^#\s+(.+)$/m.exec(md)?.[1];
  return title ? clean(title).replace(new RegExp(`^${product.replace(/-/g, '[ -]')}\\s*[-–]\\s*`, 'i'), '') || null : null;
};

const markdownIn = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? markdownIn(file) : entry.name.endsWith('.md') ? [file] : [];
  });

function cloneCatalog(root, product) {
  const base = path.join(root, 'docs/data', product);
  const byFeature = new Map();
  for (const file of markdownIn(base)) {
    const relative = path.relative(base, file).split(path.sep).join('/');
    const dir = path.posix.dirname(relative);
    const feature = dir === '.' ? relative.replace(/\.md$/, '') : dir;
    byFeature.set(feature, [...(byFeature.get(feature) ?? []), file]);
  }
  const features = [];
  const pages = new Map();
  const all = [];
  for (const [feature, files] of [...byFeature].sort(([a], [b]) => a.localeCompare(b))) {
    const isMain = (file) => ['index', path.posix.basename(feature)].includes(path.basename(file, '.md'));
    files.sort((a, b) => Number(isMain(b)) - Number(isMain(a)) || a.localeCompare(b));
    const seen = new Set();
    const demos = [];
    for (const file of files) {
      const md = fs.readFileSync(file, 'utf8');
      const prefix = isMain(file) ? '' : (pageTitle(md, product) ?? path.basename(file, '.md'));
      for (const demo of pageDemos(md, { resolve: (marker) => checkoutDemo(path.dirname(file), marker), prefix, tidy, title: tidy })) {
        if (!seen.has(demo.name)) {
          seen.add(demo.name);
          demos.push({ ...demo, plan: tierOf(demo.source), url: file });
        }
      }
    }
    if (demos.length) {
      const plan = planRange(demos.map((d) => d.plan));
      features.push({ feature, plan, demos: demos.length });
      pages.set(feature, { product, feature, url: files[0], plan, demos });
      all.push(...demos.map((d) => ({ ...d, feature })));
    }
  }
  return { url: base, features, page: (feature) => pages.get(feature) ?? null, all };
}

const copyCatalog = (product) => ({
  url: xProduct(product).url,
  features: xProduct(product).features,
  page: (feature) => xDemosFor(product, feature),
  all: xAllDemos(product).demos,
});

/** The catalog of `product` from `source` (see demosSources' `x`). */
export const xCatalog = (source, product) => (source.kind === 'checkout' ? cloneCatalog(source.root, product) : copyCatalog(product));
