/**
 * @file Docs demos read from the build a run renders: the docs a material-ui clone holds in source, or the markdown
 * docs @mui/material ships in its package (9.5.0 and later, PR builds too). A build with neither uses the CLI's copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildSetting, materialIn, parseBuild, resolveBuild } from './build.mjs';
import { checkoutAt } from './checkout.mjs';
import { demoSource, demosFor } from './demos.mjs';
import { xDemoSource } from './demosX.mjs';

const CHECKOUT_DOCS = 'docs/data/material/components';
const PACKAGE_DOCS = 'docs/material-ui';

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null);

/** A shipped page's demo: a tsx block with a default-exported function, or any block ending in `export default Name;` (hand-written snippets use `export default function` in jsx). */
const inlineDemoName = (lang, source) => /^export default (\w+);\s*$/m.exec(source)?.[1] ?? (lang === 'tsx' || lang === 'ts' ? /^export default function (\w+)/m.exec(source)?.[1] : undefined);

export const clean = (text) =>
  text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*]/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const firstSentence = (text) => (/^(.*?[.!?])(\s|$)/.exec(text)?.[1] ?? text).slice(0, 160);

/** The `components:` a docs page's front matter lists. */
export function pageComponents(md) {
  const frontMatter = /^---\n([\s\S]*?)\n---/.exec(md)?.[1] ?? '';
  const line = /^components:\s*(.+)$/m.exec(frontMatter)?.[1] ?? '';
  return line
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
}

/**
 * The demos of one docs page, in order, with the section and the sentence that introduces each. In a clone's source a
 * demo is a `{{"demo": "Name.js"}}` or `{{"component": "file://./demos/x/index.ts"}}` marker, which `resolve` turns
 * into source; in the markdown a package ships (`inline`), it is a code block holding `export default function Name`.
 */
export function pageDemos(md, { resolve = () => null, inline = false, prefix = '', tidy = clean, title = (text) => text.trim() } = {}) {
  const body = md.replace(/^---\n[\s\S]*?\n---\n/, '');
  const demos = [];
  const under = (text) => (prefix ? `${prefix} › ${text}` : text);
  let h2 = prefix || 'Overview';
  let h3 = null;
  let paragraphs = [];
  let current = [];
  let block = null;
  const flush = () => {
    if (current.length) {
      paragraphs.push(current.join(' '));
      current = [];
    }
  };
  const add = (demo) => {
    flush();
    demos.push({ ...demo, section: h3 ? `${h2} › ${h3}` : h2, description: firstSentence(tidy(paragraphs.at(-1) ?? '')) });
    paragraphs = [];
  };
  for (const line of body.split('\n')) {
    if (block) {
      if (line.startsWith('```')) {
        const source = `${block.lines.join('\n')}\n`;
        const name = inline && inlineDemoName(block.lang, source);
        if (name) {
          add({ name, ...(block.lang === 'tsx' || block.lang === 'ts' ? { lang: 'tsx', source } : { lang: 'js', source, js: source }) });
        }
        block = null;
      } else {
        block.lines.push(line);
      }
      continue;
    }
    const opening = /^```(\w*)/.exec(line);
    if (opening) {
      flush();
      block = { lang: opening[1], lines: [] };
      continue;
    }
    const heading = /^(#{2,3})\s+(.+)$/.exec(line);
    if (heading) {
      [h2, h3] = heading[1] === '##' ? [under(title(heading[2])), null] : [h2, title(heading[2])];
      paragraphs = [];
      current = [];
      continue;
    }
    const marker = /\{\{"demo":\s*"([\w-]+)\.js"/.exec(line)?.[1] ?? /\{\{"component":\s*"file:\/\/(\.\/[^"]+)"/.exec(line)?.[1];
    if (marker) {
      const demo = resolve(marker);
      if (demo) {
        add(demo);
      }
      continue;
    }
    if (!line.trim()) {
      flush();
    } else if (!line.startsWith('{{') && !line.startsWith(':::') && !line.startsWith('<')) {
      current.push(line.trim());
    }
  }
  return demos;
}

/** A demo marker in a clone's page → its source: `Name` (Name.tsx + Name.js twin) or `./demos/x/index.ts` (the file it wraps). */
export function checkoutDemo(dir, marker) {
  if (!marker.startsWith('./')) {
    const tsx = read(path.join(dir, `${marker}.tsx`));
    const js = read(path.join(dir, `${marker}.js`));
    return tsx || js ? { name: marker, lang: tsx ? 'tsx' : 'js', source: tsx ?? js, ...(js ? { js } : {}) } : null;
  }
  const index = path.join(dir, marker);
  const imported = [...(read(index) ?? '').matchAll(/^import (\w+) from ['"]\.\/([\w-]+?)(?:\.[jt]sx?)?['"];?\s*$/gm)].find(([, , file]) => file !== 'client');
  if (!imported) {
    return null;
  }
  const [, name, file] = imported;
  const tsx = read(path.join(path.dirname(index), `${file}.tsx`));
  const js = read(path.join(path.dirname(index), `${file}.js`));
  return tsx || js ? { name, lang: tsx ? 'tsx' : 'js', source: tsx ?? js, ...(js ? { js } : {}) } : null;
}

const kebab = (label) => label.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/**
 * The docs page for `label` among the pages listing it: the page the CLI copy maps it to, else one named after it
 * (Button → buttons.md, react-button.md), else one listing it first, else the first listing it.
 */
function pageListing(files, label, preferred) {
  const listing = files.map((file) => ({ file, md: read(file) })).filter(({ md }) => pageComponents(md).includes(label));
  const stems = [preferred, kebab(label), `${kebab(label)}s`, `react-${kebab(label)}`, `react-${kebab(label)}s`].filter(Boolean);
  const named = stems.map((stem) => listing.find(({ file }) => path.basename(file, '.md') === stem)).find(Boolean);
  return named ?? listing.find(({ md }) => pageComponents(md)[0] === label) ?? listing[0] ?? null;
}

function checkoutPage(root, label, preferred) {
  const dir = path.join(root, CHECKOUT_DOCS);
  const files = fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => path.join(dir, entry.name, `${entry.name}.md`));
  const found = pageListing(files.filter((file) => fs.existsSync(file)), label, preferred);
  return found && { url: found.file, demos: pageDemos(found.md, { resolve: (marker) => checkoutDemo(path.dirname(found.file), marker) }) };
}

function packagePage(docsDir, label, preferred) {
  const files = fs.readdirSync(docsDir).filter((file) => file.endsWith('.md')).map((file) => path.join(docsDir, file));
  const found = pageListing(files, label, preferred);
  return found && { url: found.file, demos: pageDemos(found.md, { inline: true }) };
}

const versionAt = (file) => JSON.parse(read(file) ?? '{}').version ?? 'source';

/** The material-ui or mui-x clone `cwd` is in, told apart by the docs it holds. */
function cloneDocs(cwd) {
  const root = checkoutAt(cwd);
  if (root && fs.existsSync(path.join(root, CHECKOUT_DOCS))) {
    return { repo: 'material-ui', root, version: versionAt(path.join(root, 'packages/mui-material/package.json')) };
  }
  if (root && fs.existsSync(path.join(root, 'docs/data/data-grid'))) {
    return { repo: 'mui-x', root, version: versionAt(path.join(root, 'packages/x-data-grid/package.json')) };
  }
  return null;
}

const materialCopy = (note = null) => ({ library: 'material', kind: 'copy', version: demoSource().replace(/^v/, ''), note });

const materialDocs = (materialDir, version, label = null) => {
  const docs = materialDir && path.join(materialDir, PACKAGE_DOCS);
  return docs && fs.existsSync(docs) ? { library: 'material', kind: 'package', version, label, docs } : materialCopy(`@mui/material ${version} ships no docs`);
};

/**
 * Where a run's Material UI and MUI X demos come from: { material, x }, each { library, kind: 'checkout' | 'package' |
 * 'copy', version, … }. A clone is read from source. Otherwise Material UI demos come from the docs the build's
 * @mui/material ships, and MUI X demos (no package ships docs) from the CLI's copy. With no --build and no installed
 * @mui/material, Material UI demos come from the copy too.
 */
export async function demosSources({ flag, cwd = process.cwd() } = {}) {
  const chosen = flag !== undefined ? parseBuild(flag) : buildSetting(cwd);
  const clone = !chosen || chosen.kind === 'checkout' ? cloneDocs(cwd) : null;
  if (chosen?.kind === 'checkout' && !clone) {
    throw new Error(`build checkout: ${path.resolve(cwd)} is not inside a material-ui or mui-x clone with its docs`);
  }
  const x = clone?.repo === 'mui-x' ? { library: 'x', kind: 'checkout', repo: 'mui-x', root: clone.root, version: clone.version } : { library: 'x', kind: 'copy', version: xDemoSource().replace(/^v/, '') };
  const material = async () => {
    if (clone?.repo === 'material-ui') {
      return { library: 'material', kind: 'checkout', repo: 'material-ui', root: clone.root, version: clone.version };
    }
    if (chosen?.kind === 'cli') {
      return materialCopy();
    }
    if (chosen && !clone) {
      const build = await resolveBuild({ flag, cwd });
      return materialDocs(build.path, build.version, build.label);
    }
    const installed = materialIn(clone?.root ?? cwd);
    return installed ? materialDocs(installed, versionAt(path.join(installed, 'package.json'))) : materialCopy('no @mui/material installed here');
  };
  return { material, x };
}

export const describeSource = (source) =>
  ({
    checkout: `the ${source.repo} clone at ${source.root} (${source.repo === 'mui-x' ? 'MUI X' : '@mui/material'} ${source.version})`,
    package: `the docs shipped with @mui/material ${source.version}${source.label && source.label !== source.version ? ` (PR build ${source.label})` : ''}`,
    copy: `the CLI's copy of the ${source.library === 'x' ? 'MUI X' : 'Material UI'} ${source.version} docs${source.note ? ` (${source.note})` : ''}`,
  })[source.kind];

/**
 * One component's docs page from `source`, and the source it came from: a release of the copy's version reads the copy
 * for the pages it has (the same docs, with JavaScript versions). A PR build keeps its own docs, since it reports the
 * last release's version.
 */
export async function demoPage(source, component) {
  const label = component.replace(/^Mui/, '');
  const copied = await demosFor(component);
  if (source.kind === 'checkout') {
    return { page: checkoutPage(source.root, label, copied?.slug), from: source };
  }
  if (source.kind === 'package') {
    const release = !source.label || source.label === source.version;
    if (copied && release && source.version === demoSource().replace(/^v/, '')) {
      return { page: copied, from: materialCopy() };
    }
    return { page: packagePage(source.docs, label, copied && path.basename(new URL(copied.url).pathname)), from: source };
  }
  return { page: copied, from: source };
}
