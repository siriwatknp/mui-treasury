import { PASCAL_HINT, resolveName } from '../lib/aliases.mjs';
import { handleCoreDemos } from '../lib/coreRender.mjs';

function targetOf(name) {
  const target = resolveName(name);
  if (!target) {
    throw new Error(`${name}: ${PASCAL_HINT}`);
  }
  return target;
}

/** The feature page an MUI X demo is on; several pages with that name need the feature named. */
async function featureOf(target, demo, asPick) {
  const { xAllDemos, xProduct } = await import('../lib/demosX.mjs');
  const features = [...new Set(xAllDemos(target.product).demos.filter((d) => d.name === demo).map((d) => d.feature))];
  if (features.length === 1) {
    return features[0];
  }
  if (!features.length) {
    const known = xProduct(target.product).features.map((f) => f.feature);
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
  const pairs = [];
  for (const demo of demos) {
    const feature = slash === -1 ? await featureOf(target, demo, true) : head.slice(slash + 1);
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
  const { demosSource, describeSource } = await import('../lib/docsPages.mjs');
  const { demosFor, demoSource } = await import('../lib/demos.mjs');
  const copy = `the CLI's copy of the Material UI ${demoSource().replace(/^v/, '')} docs`;
  const missing = [];
  for (const { component } of pairs) {
    if (!component.includes('/') && !(await demosFor(component))) {
      missing.push(component.replace(/^Mui/, ''));
    }
  }
  if (missing.length) {
    throw new Error(`composing uses ${copy}, which has no demos for ${[...new Set(missing)].join(', ')}`);
  }
  const source = await demosSource({ flag: options.build });
  if (source.kind !== 'copy') {
    note('·', `composing uses ${copy}, not ${describeSource(source)}`);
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
    const { demoPage, demosSource, describeSource } = await import('../lib/docsPages.mjs');
    const from = await demosSource({ flag: options.build });
    const describe = describeSource(from);
    if (!program.opts().json) {
      note('📚', `demos from ${describe}`);
    }
    await handleCoreDemos(program, target.component, { demo, js: options.js, copy: options.copy }, { page: await demoPage(from, target.component), from, describe });
    return;
  }
  const [second, third, extra] = rest;
  if (extra) {
    throw new Error(`\`mui demos ${target.label} [feature] <Demo>\` takes one demo argument (a comma list composes several), got also: ${extra}`);
  }
  const { xProduct, xDemosFor, xAllDemos, xDemoSource } = await import('../lib/demosX.mjs');
  if (!program.opts().json && !composing(rest[1] ?? rest[0], options)) {
    note('📚', `demos from the CLI's copy of the MUI X ${xDemoSource().replace(/^v/, '')} docs`);
  }
  const { renderDemoList, printOneDemo } = await import('../lib/xRender.mjs');
  const { product, label } = target;
  const page = second ? xDemosFor(product, second) : null;
  if (second && !page && third) {
    throw new Error(`no feature '${second}' in ${label} — features: ${xProduct(product).features.map((f) => f.feature).join(', ')}`);
  }
  const feature = page ? second : null;
  const demo = page ? third : second;
  requireDemoToCompose(demo, options, `mui demos ${label} <Demo>`);
  if (composing(demo, options)) {
    await compose(program, await pairsOfPick(`${label}${feature ? `/${feature}` : ''}:${demo}`), options);
    return;
  }
  if (demo) {
    const demoFeature = feature ?? (await featureOf(target, demo, false));
    const demoPage = xDemosFor(product, demoFeature);
    await printOneDemo(program, { product, feature: demoFeature, url: demoPage.url, demos: demoPage.demos }, demo, options);
    return;
  }
  if (!feature) {
    renderDemoList(program, { product, label, ...xAllDemos(product), feature: null });
    return;
  }
  renderDemoList(program, { product, label, url: page.url, demos: page.demos, feature });
}
