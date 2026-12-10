import { PASCAL_HINT, resolveName } from '../lib/aliases.mjs';
import { handleCoreDemos } from '../lib/coreRender.mjs';

function targetOf(name) {
  const target = resolveName(name);
  if (!target) {
    throw new Error(`${name}: ${PASCAL_HINT}`);
  }
  return target;
}

/** The feature page an MUI X demo is on in `catalog`; several pages with that name need the feature named. */
function featureOf(target, demo, asPick, catalog) {
  const features = [...new Set(catalog.all.filter((d) => d.name === demo).map((d) => d.feature))];
  if (features.length === 1) {
    return features[0];
  }
  if (!features.length) {
    const known = catalog.features.map((f) => f.feature);
    throw new Error(`no demo or feature '${demo}' in ${target.label} — \`mui demos ${target.label}\` lists the demos; features: ${known.join(', ')}`);
  }
  const choices = features.map((f) => (asPick ? `${target.label}/${f}:${demo}` : `\`mui demos ${target.label} ${f} ${demo}\``));
  throw new Error(`${demo} is on several ${target.label} pages — name one: ${choices.join(', ')}`);
}

/** `Button:A,B`, `DataGrid:A` or `DataGrid/filtering:A` → { component, demo } pairs. */
async function pairsOfPick(pick) {
  const colon = pick.indexOf(':');
  if (colon === -1) {
    throw new Error(`composing across components takes Component:Demo for every argument, got: ${pick}`);
  }
  const head = pick.slice(0, colon);
  const slash = head.indexOf('/');
  const target = targetOf(slash === -1 ? head : head.slice(0, slash));
  const demos = pick.slice(colon + 1).split(',').filter(Boolean);
  if (target.kind === 'core') {
    if (slash !== -1) {
      throw new Error(`${target.label} has one docs page: pick ${target.label}:<Demo>`);
    }
    return demos.map((demo) => ({ component: target.component, demo }));
  }
  const { xCatalog } = await import('../lib/docsPagesX.mjs');
  const copy = xCatalog({ kind: 'copy' }, target.product);
  const pairs = [];
  for (const demo of demos) {
    const feature = slash === -1 ? featureOf(target, demo, true, copy) : head.slice(slash + 1);
    pairs.push({ component: `${target.product}/${feature}`, demo });
  }
  return pairs;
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
  const { demosSources, describeSource } = await import('../lib/docsPages.mjs');
  const { demosFor, demoSource } = await import('../lib/demos.mjs');
  const { xDemoSource } = await import('../lib/demosX.mjs');
  const copies = { material: `the CLI's copy of the Material UI ${demoSource().replace(/^v/, '')} docs`, x: `the CLI's copy of the MUI X ${xDemoSource().replace(/^v/, '')} docs` };
  const copy = copies.material;
  const missing = [];
  for (const { component } of pairs) {
    if (!component.includes('/') && !(await demosFor(component))) {
      missing.push(component.replace(/^Mui/, ''));
    }
  }
  if (missing.length) {
    throw new Error(`composing uses ${copy}, which has no demos for ${[...new Set(missing)].join(', ')}`);
  }
  const sources = await demosSources({ flag: options.build });
  const used = [pairs.some(({ component }) => !component.includes('/')) && (await sources.material()), pairs.some(({ component }) => component.includes('/')) && sources.x];
  for (const source of used.filter((s) => s && s.kind !== 'copy')) {
    note('·', `composing uses ${copies[source.library]}, not ${describeSource(source)}`);
  }
  const { composePicks } = await import('../lib/composePicks.mjs');
  await composePicks(program, pairs, options);
}

const note = (mark, text) => console.error(`${mark} ${text}`);

export async function run(program, name, rest, options) {
  const args = [name, ...rest];
  if (args.some((arg) => arg.includes(':'))) {
    const pairs = [];
    for (const arg of args) {
      pairs.push(...(await pairsOfPick(arg)));
    }
    await compose(program, pairs, options);
    return;
  }
  const target = targetOf(name);
  if (target.kind === 'core') {
    const [demo, extra] = rest;
    if (extra) {
      throw new Error(`${target.label} has one docs page — \`mui demos ${target.label} <Demo>\``);
    }
    if (composing(demo, options)) {
      await compose(program, await pairsOfPick(`${target.label}:${demo}`), options);
      return;
    }
    requireDemoToCompose(demo, options, `mui demos ${target.label} <Demo>`);
    const { demoPage, demosSources, describeSource } = await import('../lib/docsPages.mjs');
    const { page, from } = await demoPage(await (await demosSources({ flag: options.build })).material(), target.component);
    const describe = describeSource(from);
    if (!program.opts().json) {
      note('📚', `demos from ${describe}`);
    }
    await handleCoreDemos(program, target.component, { demo, js: options.js, copy: options.copy }, { page, from, describe });
    return;
  }
  const [second, third, extra] = rest;
  if (extra) {
    throw new Error(`\`mui demos ${target.label} [feature] <Demo>\` takes one demo argument (a comma list composes several), got also: ${extra}`);
  }
  const { demosSources, describeSource } = await import('../lib/docsPages.mjs');
  const { xCatalog } = await import('../lib/docsPagesX.mjs');
  const { renderDemoList, printOneDemo } = await import('../lib/xRender.mjs');
  const { product, label } = target;
  const source = (await demosSources({ flag: options.build })).x;
  const catalog = xCatalog(source, product);
  const from = { kind: source.kind, version: source.version, ...(source.root ? { path: source.root } : {}) };
  const page = second ? catalog.page(second) : null;
  if (second && !page && third) {
    throw new Error(`no feature '${second}' in ${label} — features: ${catalog.features.map((f) => f.feature).join(', ')}`);
  }
  const feature = page ? second : null;
  const demo = page ? third : second;
  requireDemoToCompose(demo, options, `mui demos ${label} <Demo>`);
  if (composing(demo, options)) {
    await compose(program, await pairsOfPick(`${label}${feature ? `/${feature}` : ''}:${demo}`), options);
    return;
  }
  if (!program.opts().json) {
    note('📚', `demos from ${describeSource(source)}`);
  }
  if (demo) {
    const demoPage = catalog.page(feature ?? featureOf(target, demo, false, catalog));
    const found = demoPage.demos.find((d) => d.name === demo);
    if (options.js && found && !found.js && source.kind !== 'copy') {
      throw new Error(`${demo} has no JavaScript version in ${describeSource(source)}`);
    }
    await printOneDemo(program, { product, feature: demoPage.feature, url: demoPage.url, demos: demoPage.demos, from }, demo, options);
    return;
  }
  if (!feature) {
    renderDemoList(program, { product, label, url: catalog.url, demos: catalog.all, feature: null, from });
    return;
  }
  renderDemoList(program, { product, label, url: page.url, demos: page.demos, feature, from });
}
