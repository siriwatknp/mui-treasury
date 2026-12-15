import fs from 'node:fs';
import path from 'node:path';
import { PASCAL_HINT, resolveName, xProductLabel, xProductName } from '../lib/aliases.mjs';
import { claimText, winningDeclarations } from '../lib/authoredTokens.mjs';
import { jsonOut } from '../lib/json.mjs';
import { parsePropsKey } from '../lib/match.mjs';

const ASPECTS = ['height', 'width', 'padding', 'margin', 'gap', 'icon'];
const DEFAULT_ASPECTS = ['height', 'padding', 'gap', 'icon'];

/**
 * Claims for one element. Routes come only from --routes (pinned); everything else is left for the
 * harness to spread across sides once it knows which claims actually draw something.
 */
export function claimsFor(selector, aspects, routes = {}) {
  const pin = (key) => routes[key] ?? routes[key.split('-')[0]];
  const all = {
    height: [{ on: selector, aspect: 'size', axis: 'block', key: 'height' }],
    width: [{ on: selector, aspect: 'size', axis: 'inline', key: 'width' }],
    padding: [
      { on: selector, aspect: 'padding', axis: 'block', key: 'padding-block' },
      { on: selector, aspect: 'padding', axis: 'inline', key: 'padding-inline' },
    ],
    margin: [
      { on: selector, aspect: 'margin', axis: 'block', key: 'margin-block' },
      { on: selector, aspect: 'margin', axis: 'inline', key: 'margin-inline' },
    ],
    gap: [{ on: selector, aspect: 'gap', key: 'gap' }],
    icon: [{ on: selector, aspect: 'icon', key: 'icon' }],
  };
  return aspects.flatMap((a) => all[a]).map(({ key, ...claim }) => (pin(key) ? { ...claim, route: pin(key), pinned: true } : claim));
}

async function withTokens(helpers, claims) {
  const selectors = claims.map((claim, i) => (claim.aspect === 'icon' ? `:is(svg[data-annotate-${i}], [data-annotate-${i}] svg)` : `[data-annotate-${i}]`));
  const styles = await helpers.authoredStyles(selectors);
  return claims.map((claim, i) => {
    const found = styles[i] && { levels: [styles[i].own, ...styles[i].inherited].map(winningDeclarations), computed: styles[i].computed };
    const text = claimText(claim, found);
    return text === undefined ? claim : { ...claim, text };
  });
}

/** One annotated render of `slot`, in an open capture session: what `annotate` draws and the claims it drew from. */
export async function drawSlot(runCapture, helpers, { component, slot = 'root', props = {}, aspects, routes = {}, scheme = 'light', demo = null, tokens = false }, whileHeld = async () => {}) {
  const { annotateSelector, captureWith, renderFor, slotsOf } = await import('../lib/renders.mjs');
  const known = await slotsOf(component);
  const selector = annotateSelector(component, slot);
  let claims = claimsFor(selector, aspects, routes);
  const cfg = { slots: known.length ? known : [...new Set(['root', slot])], annotate: { claims, scheme } };
  const held = async (out) => {
    if (out.absent) {
      return null;
    }
    let redrawn = null;
    if (tokens) {
      claims = await withTokens(helpers, cfg.annotate.claims);
      redrawn = await runCapture({ redraw: true, annotate: { ...cfg.annotate, claims } });
    }
    return (await whileHeld(redrawn ?? out)) ?? redrawn;
  };
  const draw = (render) => captureWith(runCapture, helpers, { component, render, target: slot }, cfg, held);
  if (!demo) {
    const render = renderFor(component, { props, slot });
    return { out: await draw(render), render, selector, claims };
  }
  const render = { kind: 'demo', demo: demo.label, url: `/@fs${demo.file}`, props: {}, interaction: [] };
  const out = await draw(render);
  if (out.absent !== 'missing') {
    return { out, render, selector, claims };
  }
  await helpers.clear();
  const opened = { ...render, interaction: ['popup'] };
  return { out: await draw(opened), render: opened, selector, claims };
}

export async function run(program, name, options) {
  const bareName = name.replace(/^Unstable_/, '');
  const target = resolveName(bareName);
  if (!target) {
    throw new Error(`${name}: ${PASCAL_HINT}`);
  }
  if (target.kind === 'x' && !target.component) {
    const { X_STYLED, xStyledProducts } = await import('../lib/xStyled.mjs');
    if (xStyledProducts().includes(target.product)) {
      const { keys, exports } = X_STYLED[target.product];
      // the parts this component renders (BarChart's bar, axis, legend…), else every part of the product
      const own = keys.filter((k) => exports[k] === target.label);
      const parts = (own.length ? own : keys).map((k) => k.replace(/^Mui/, ''));
      throw new Error(`${target.label} has no styles of its own — annotate one of the parts it renders: ${parts.join(', ')}`);
    }
    const covered = ['Material UI', ...xStyledProducts().map((p) => `MUI X ${xProductLabel[p]}`)].join(', ');
    throw new Error(`${target.label} is MUI X — style rows cover ${covered} for now; \`mui demos ${xProductName(target.product)}\` lists its demos`);
  }
  const component = target.component;
  const asked = options.aspects?.split(',').map((a) => a.trim());
  const unknown = (asked ?? []).filter((a) => !ASPECTS.includes(a));
  if (unknown.length) {
    throw new Error(`unknown aspect ${unknown.join(', ')} — use ${ASPECTS.join(', ')}`);
  }
  const routes = options.routes ? JSON.parse(fs.readFileSync(path.resolve(options.routes), 'utf8')) : {};
  const props = options.props ? parsePropsKey(options.props) : {};
  if (options.demo && options.props) {
    throw new Error('--props sets the generated render; with --demo, set the props in the demo file');
  }
  const { step, note } = await import('../lib/progress.mjs');
  let demo = null;
  if (options.demo) {
    const { ensureDemo } = await import('../lib/demoSource.mjs');
    demo = await ensureDemo(options.demo, { step });
  }
  const { shippedComponents } = await import('../lib/seams.mjs');
  if (!demo && !shippedComponents().has(component)) {
    throw new Error(`unknown component: ${name} — this CLI has no recipe for it; for a component newer than this CLI's data, such as one a PR adds, pass --demo <file|link> with a demo that renders it`);
  }
  const { selectBuild } = await import('../lib/styleRecord.mjs');
  const build = await selectBuild({ flag: options.build, demoLink: demo?.impliedBuild });
  if (demo?.impliedBuild && options.build === undefined && build.kind !== 'pr') {
    note('🔗', `the --demo link is pinned to a material-ui commit, but "mui-cli".build in package.json picks the ${build.kind} build: pass --build ${demo.impliedBuild} to render that commit's PR build`);
  }
  const { renderFor, propsKeyOf } = await import('../lib/renders.mjs');
  const slot = options.slot ?? 'root';
  const { loadGraph, loadSeams } = await import('../lib/seams.mjs');
  const { graph } = loadGraph();
  const { byComponent } = loadSeams();
  const withBases = (name, seen = new Set()) => (seen.has(name) ? [] : (seen.add(name), [name, ...[graph[name]?.extends ?? []].flat().flatMap((base) => withBases(base, seen))]));
  const stylesMargin = withBases(component).some((name) => (byComponent.get(name) ?? []).some((row) => row.slot === slot && !row.internal && /^margin/.test(row.prop)));
  const aspects = asked ?? [...DEFAULT_ASPECTS, ...(stylesMargin ? ['margin'] : [])];
  if (!demo) {
    // a slot that can't be shown fails before the render starts
    renderFor(component, { props, slot });
  }
  const propsKey = propsKeyOf(props);
  const themeFile = options.theme ? path.resolve(options.theme) : undefined;
  const fonts = await (await import('../lib/fonts.mjs')).fontsForTheme(themeFile, options);
  const scheme = options.scheme === 'dark' ? 'dark' : 'light';
  const shot = path.resolve(options.shot ?? `annotate-${component.replace(/^Mui/, '')}${propsKey === 'base' ? '' : `-${propsKey.replace(/[=,]/g, '-')}`}${build.label ? `@${build.label}` : ''}.png`);

  const { withCapture } = await import('../lib/capture.mjs');
  const { out, render, selector, claims } = await withCapture(
    (runCapture, helpers) => drawSlot(runCapture, helpers, { component, slot, props, aspects, routes, scheme, demo, tokens: Boolean(options.tokens) }, (drawn) => helpers.screenshotDrawn(drawn.frame, shot)),
    { themeFile, fonts, colorScheme: scheme, scale: 2, build, demoFile: demo?.file },
  );
  if (out.absent) {
    const label = component.replace(/^Mui/, '');
    const why = { missing: 'is not in this render', hidden: 'is in this render but hidden (visibility: hidden — shown on hover or in a state)', empty: 'is in this render but has no size (0×0)' }[out.absent];
    const fix = demo ? `check that ${demo.label} renders it (a closed popup is opened by clicking its trigger)` : 'pass --props that show it';
    throw new Error(`${label} ${slot} ${why} — ${fix}`);
  }
  const collided = out.collisions.labelOverLabel.length + out.collisions.labelOverComponent.length;
  if (options.strict && collided) {
    process.exitCode = 1;
  }
  if (program.opts().json) {
    jsonOut('annotate', { component, propsKey, build, ...out, frame: undefined, selector, claims, shot, ...(demo && { demo: demo.url ?? demo.file }) });
    return;
  }
  console.log(`annotate ${component.replace(/^Mui/, '')} [${propsKey}] ${slot}${render.kind === 'demo' ? ` · in ${demo ? '' : 'docs demo '}${render.demo}` : ''}\n`);
  for (const item of out.items) {
    const what = item.kind === 'band' ? `${item.tone} ${item.tone === 'gap' ? 'between children' : item.measures === 'x' ? 'left/right' : 'top/bottom'}` : item.icon ? 'icon' : item.measures === 'x' ? 'width' : 'height';
    console.log(`  ${what.padEnd(22)} ${item.label.padEnd(14)} label ${item.gutter}`);
  }
  if (!collided) {
    console.log('\n  no label collisions');
  }
  for (const [a, b] of out.collisions.labelOverLabel) {
    console.log(`\n  ✗ label "${a}" overlaps "${b}" — move one with --routes (gutter / shift / out)`);
  }
  for (const label of out.collisions.labelOverComponent) {
    console.log(`  ✗ label "${label}" sits on the component — move it with --routes`);
  }
  console.log(`\n→ ${shot}`);
}
