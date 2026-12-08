import { resolveToken } from '../lib/aliases.mjs';
import { handleCoreDemos } from '../lib/coreRender.mjs';

const UNKNOWN = (name) => `unknown: ${name} — pass a Material UI component (e.g. Button), an alias (e.g. tag) or an MUI X product (data-grid, charts, date-pickers, tree-view)`;

/** `Button:BasicButtons,OutlinedButtons` or `data-grid/filtering:QuickFilteringGrid` → { component, demo } pairs. */
function pairsOfPick(pick) {
  const colon = pick.indexOf(':');
  if (colon === -1) {
    throw new Error(`composing across components takes Component:Demo for every argument, got: ${pick}`);
  }
  const raw = pick.slice(0, colon);
  const slash = raw.indexOf('/');
  const target = resolveToken(slash === -1 ? raw : raw.slice(0, slash));
  if (target?.kind === 'x' && slash === -1) {
    throw new Error(`${target.label} is MUI X — pick its demos as ${target.product}/<feature>:<Demo>`);
  }
  const component = slash !== -1 ? `${target?.kind === 'x' ? target.product : raw.slice(0, slash)}${raw.slice(slash)}` : (target?.component ?? (raw.startsWith('Mui') ? raw : `Mui${raw}`));
  return pick
    .slice(colon + 1)
    .split(',')
    .filter(Boolean)
    .map((demo) => ({ component, demo }));
}

function requireDemoToCompose(demo, options, usage) {
  if (!demo && (options.theme || options.out)) {
    throw new Error(`--theme and -o compose demos: name them, \`${usage}\``);
  }
}

const composing = (demo, options) => Boolean(demo && (demo.includes(',') || options.theme || options.out));

async function compose(program, pairs, options) {
  if (!pairs.length) {
    throw new Error('name the demos to compose, e.g. `mui demos Button BasicButtons,OutlinedButtons`');
  }
  const { composePicks } = await import('../lib/composePicks.mjs');
  await composePicks(program, pairs, options);
}

export async function run(program, name, rest, options) {
  const args = [name, ...rest];
  if (args.some((arg) => arg.includes(':'))) {
    await compose(program, args.flatMap(pairsOfPick), options);
    return;
  }
  const target = resolveToken(name);
  if (!target) {
    throw new Error(UNKNOWN(name));
  }
  if (target.kind === 'core') {
    const [demo, extra] = rest;
    if (extra) {
      throw new Error(`${target.label} is a component — \`mui demos ${target.label} <Demo>\` (no feature level)`);
    }
    if (composing(demo, options)) {
      await compose(program, pairsOfPick(`${target.component}:${demo}`), options);
      return;
    }
    requireDemoToCompose(demo, options, `mui demos ${target.label} <Demo>`);
    await handleCoreDemos(program, target.component, { demo, js: options.js, copy: options.copy });
    return;
  }
  const [feature, demo, extra] = rest;
  if (extra) {
    throw new Error(`\`mui demos ${target.label} <feature> <Demo>\` takes one demo argument (a comma list composes several), got also: ${extra}`);
  }
  requireDemoToCompose(demo, options, `mui demos ${target.product} <feature> <Demo>`);
  const { xProduct, xDemosFor, xAllDemos } = await import('../lib/demosX.mjs');
  const { renderDemoList, printOneDemo } = await import('../lib/xRender.mjs');
  const { product, label } = target;
  if (!feature) {
    renderDemoList(program, { product, label, ...xAllDemos(product), feature: null });
    return;
  }
  const page = xDemosFor(product, feature);
  if (!page) {
    throw new Error(`no feature '${feature}' in ${label} — features: ${xProduct(product).features.map((f) => f.feature).join(', ')}`);
  }
  if (composing(demo, options)) {
    await compose(program, pairsOfPick(`${product}/${feature}:${demo}`), options);
    return;
  }
  if (demo) {
    await printOneDemo(program, { product, feature, url: page.url, demos: page.demos }, demo, options);
    return;
  }
  renderDemoList(program, { product, label, url: page.url, demos: page.demos, feature });
}
