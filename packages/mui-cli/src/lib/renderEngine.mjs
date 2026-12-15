import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildKey, demosDir, pruneUnused, rendersDir, viteCacheFor } from './cache.mjs';
import { facts } from './data.mjs';

export const HARNESS_DIR = path.resolve(fileURLToPath(import.meta.url), '../../../harness');

export const MEASURE_STACK_HINT =
  'rendering needs the optional peer packages: npm i -D vite @vitejs/plugin-react react react-dom @emotion/react @emotion/styled playwright-core ' +
  '(plus Google Chrome installed)';

const requireHere = createRequire(import.meta.url);

const RENDER_PEERS = ['vite', '@vitejs/plugin-react', 'react', 'react-dom', '@emotion/react', '@emotion/styled', 'playwright-core'];

export function checkRenderPeers() {
  const missing = RENDER_PEERS.filter((name) => {
    try {
      import.meta.resolve(name);
      return false;
    } catch {
      return true;
    }
  });
  if (missing.length) {
    throw new Error(`${missing.join(', ')} not found — ${MEASURE_STACK_HINT}`);
  }
}

export async function importPeer(name) {
  try {
    return await import(pathToFileURL(requireHere.resolve(name)).href);
  } catch {
    throw new Error(`${name} not found — ${MEASURE_STACK_HINT}`);
  }
}

/** Run one capture config on a ready page, riding out Vite's dep-optimizer reloads. */
export async function runOn(page, cfg) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await page.evaluate((c) => window.__runCapture(c), cfg);
    } catch (err) {
      const msg = String(err.message);
      const reloadRace =
        msg.includes('Execution context was destroyed') ||
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('__runCapture is not a function');
      if (attempt >= 12 || !reloadRace) {
        throw err;
      }
      await page.waitForFunction(() => typeof window.__runCapture === 'function');
    }
  }
}

/** One DevTools session per page, kept open: detaching it would drop every emulation it set. */
const cdpOf = async (page) => (page.muiCdp ??= await page.context().newCDPSession(page));

/** Screenshot / forced-state helpers bound to one page. Results are plain data so they cross a socket. */
/** Unmount every render on the page and drop what it left behind: a root only cleared from the DOM keeps rendering, and
 * portals (an open menu) live outside #mount, where they would be the next render's first match. */
function clearRenders(page) {
  return page.evaluate(() => {
    window.__muiCliUnmountAll?.();
    const mount = document.getElementById('mount');
    mount.innerHTML = '';
    mount.removeAttribute('style');
    document.body.removeAttribute('style');
    window.__lastDrawn = null;
    [...document.body.children].filter((el) => el !== mount && el.tagName !== 'SCRIPT').forEach((el) => el.remove());
  });
}

export function helpersFor(page) {
  return {
    /** A clean page for the next render in the same session (renders otherwise stay side by side, as on a contact sheet). */
    clear: () => clearRenders(page),
    screenshotElement: async (selector, outPath) => {
      await page.locator(selector).screenshot({ path: outPath });
      return outPath;
    },
    screenshotDrawn: async (frame, outPath) => {
      const clipOf = ({ left, top, right, bottom }) => {
        const x = Math.max(0, Math.floor(left));
        const y = Math.max(0, Math.floor(top));
        return { x, y, width: Math.ceil(right) - x, height: Math.ceil(bottom) - y };
      };
      const viewport = page.viewportSize();
      let clip = clipOf(frame);
      let redrawn = null;
      let grown = false;
      try {
        for (let tries = 0; tries < 3; tries += 1) {
          const now = page.viewportSize();
          if (clip.x + clip.width <= now.width && clip.y + clip.height <= now.height) {
            break;
          }
          await page.setViewportSize({ width: Math.max(now.width, clip.x + clip.width), height: Math.max(now.height, clip.y + clip.height) });
          grown = true;
          redrawn = await page.evaluate(() => window.__runCapture({ redraw: true }));
          clip = clipOf(redrawn.frame);
        }
        await page.screenshot({ path: outPath, clip });
      } finally {
        if (grown) {
          await page.setViewportSize(viewport);
        }
      }
      return redrawn;
    },
    /** Put the current render in a state the way a user would: steps of { click | dblclick | hover: selector, nth? }, { tab: true }, { down | up: true }, { settle: selector }, { emulate: { touch?, print?, features?, width? } }. */
    interact: async (steps) => {
      const client = await cdpOf(page);
      for (const step of steps) {
        if (step.emulate) {
          // media a style row is written under: touch (hover: none, pointer: coarse), print, forced colors, a viewport width; {} restores.
          // Chrome ignores hover / pointer in setEmulatedMedia: only touch emulation drives them
          const { touch = false, print = false, features = [], width } = step.emulate;
          const coarse = touch || features.some((f) => /pointer$/.test(f.name) && f.value === 'coarse');
          await client.send('Emulation.setTouchEmulationEnabled', coarse ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
          await client.send('Emulation.setEmulatedMedia', { media: print ? 'print' : '', features: features.filter((f) => !/(pointer|hover)$/.test(f.name)) });
          page.muiViewport ??= page.viewportSize();
          await page.setViewportSize(width ? { width, height: page.muiViewport.height } : page.muiViewport);
        } else if (step.reset) {
          // the pointer only needs putting back after a step that pressed or moved it onto the render
          if (page.muiPointerUsed) {
            page.muiPointerUsed = false;
            await page.mouse.up();
            await page.mouse.move(0, 0);
          }
          await page.evaluate(() => document.activeElement?.blur());
        } else if (step.tab) {
          await page.locator('body').click({ position: { x: 1, y: 1 } }).catch(() => {});
          await page.keyboard.press('Tab');
        } else if (step.tabTo) {
          // keyboard focus onto the nth match, the way a user tabs to it: from the tab stop before it, one Tab press
          const at = { sel: step.tabTo, nth: step.nth ?? 0 };
          const inside = () => page.evaluate(({ sel, nth }) => {
            const el = [...document.querySelectorAll(sel)][nth];
            return Boolean(el && (el === document.activeElement || el.contains(document.activeElement)));
          }, at);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.mouse.click(1, 1);
          await page.evaluate(({ sel, nth }) => {
            document.activeElement?.blur();
            const el = [...document.querySelectorAll(sel)][nth];
            const stops = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]')].filter((s) => s.tabIndex >= 0 && !s.disabled && s.type !== 'hidden' && s.checkVisibility());
            const first = el ? stops.findIndex((s) => el === s || el.contains(s)) : -1;
            stops[first - 1]?.focus({ preventScroll: true });
          }, at);
          await page.keyboard.press('Tab');
          if (!(await inside())) {
            // not the next stop (a radio group or tabs take Tab on their selected item only): walk the page once
            await page.evaluate(() => document.activeElement?.blur());
            for (let i = 0, left = false; i < 60; i += 1) {
              await page.keyboard.press('Tab');
              if (await inside()) {
                break;
              }
              const onBody = await page.evaluate(() => document.activeElement === document.body);
              if (left && onBody) {
                break;
              }
              left ||= !onBody;
            }
          }
        } else if (step.type !== undefined) {
          // a user typing: focus the field, then key by key, Enter between lines
          await page.locator(step.into ?? '#mount input:not([type=hidden]), #mount textarea').first().click({ timeout: 1000 });
          const lines = String(step.type).split('\n');
          for (const [i, line] of lines.entries()) {
            await page.keyboard.type(line);
            if (i < lines.length - 1) {
              await page.keyboard.press('Enter');
            }
          }
          await page.mouse.move(0, 0);
          await page.waitForTimeout(100);
        } else if (step.settle) {
          // an element that mounts late (a popper positioning itself, a value moving into its portal): visible, then a box with a size, unchanged across two frames
          await page.locator(step.settle).first().waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
          await page.evaluate(async (selector) => {
            let previous = null;
            for (let i = 0; i < 60; i += 1) {
              await new Promise((resolve) => requestAnimationFrame(resolve));
              const box = document.querySelector(selector)?.getBoundingClientRect();
              const key = box && `${box.x},${box.y},${box.width},${box.height}`;
              if (key && key === previous && (box.width > 0 || box.height > 0)) {
                return;
              }
              previous = key;
            }
          }, step.settle);
        } else if (step.down) {
          page.muiPointerUsed = true;
          await page.mouse.down();
        } else if (step.up) {
          await page.mouse.up();
        } else if (step.click || step.hover || step.dblclick) {
          const target = page.locator(step.click ?? step.hover ?? step.dblclick).nth(step.nth ?? 0);
          if (!(await target.count())) {
            continue;
          }
          page.muiPointerUsed = true;
          const act = step.click ? 'click' : step.dblclick ? 'dblclick' : 'hover';
          await target[act]({ timeout: 800, force: true }).catch(() => {});
          await page.waitForTimeout(step.hover ? 50 : 200);
        }
      }
      return true;
    },
    /** An HTML page (a contact sheet of screenshots) rendered on its own page and saved as a PNG. */
    renderSheet: async (html, outPath) => {
      const sheet = await page.context().browser().newPage();
      try {
        await sheet.setContent(html);
        await sheet.screenshot({ path: outPath, fullPage: true });
      } finally {
        await sheet.close();
      }
      return outPath;
    },
    /** Per selector (its first match), the declarations that apply, as written, in cascade order: its own, then each ancestor's; plus a few computed values. */
    authoredStyles: async (selectors) => {
      const client = await cdpOf(page);
      await client.send('DOM.enable');
      await client.send('CSS.enable');
      const { root } = await client.send('DOM.getDocument', { depth: 0 });
      const asWritten = ({ cssProperties }) => (cssProperties.some((p) => p.text !== undefined) ? cssProperties.filter((p) => p.text !== undefined) : cssProperties);
      const declarationsOf = ({ matchedCSSRules = [], inlineStyle }) =>
        [...matchedCSSRules.map((match) => match.rule.style), ...(inlineStyle ? [inlineStyle] : [])].flatMap(asWritten).map(({ name, value, important }) => ({ name, value, important: Boolean(important) }));
      const computedNames = ['box-sizing', 'height', 'width', 'min-height', 'min-width', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'];
      const out = [];
      for (const selector of selectors) {
        const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
        if (!nodeId) {
          out.push(null);
          continue;
        }
        const matched = await client.send('CSS.getMatchedStylesForNode', { nodeId });
        const { computedStyle } = await client.send('CSS.getComputedStyleForNode', { nodeId });
        out.push({
          own: declarationsOf(matched),
          inherited: (matched.inherited ?? []).map(declarationsOf),
          computed: Object.fromEntries(computedStyle.filter(({ name }) => computedNames.includes(name)).map(({ name, value }) => [name, value])),
        });
      }
      return out;
    },
    forcePseudo: async (selector, pseudoClasses) => {
      const client = await cdpOf(page);
      await client.send('DOM.enable');
      await client.send('CSS.enable');
      const { root } = await client.send('DOM.getDocument', { depth: -1 });
      const { nodeIds } = await client.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
      for (const nodeId of nodeIds) {
        await client.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: pseudoClasses });
      }
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      return nodeIds.length;
    },
  };
}

/**
 * Vite (in-process, random port) + headless Chrome, with pages pooled per (colorScheme, scale, width).
 * A page goes back to the pool after its mount is cleared, so the next caller skips the page load.
 */
export async function bootEngine({ hostRoot, themeDirs = [], materialDir = null, checkoutRoot = null }) {
  const viteModule = await importPeer('vite');
  const playwright = await importPeer('playwright-core');
  const createServer = viteModule.createServer ?? viteModule.default?.createServer;
  const chromium = playwright.chromium ?? playwright.default?.chromium;
  process.env.MUI_CLI_HOST_ROOT = hostRoot;
  process.env.MUI_CLI_THEME_DIR = themeDirs.join(path.delimiter);
  process.env.MUI_CLI_MATERIAL_DIR = materialDir ?? '';
  process.env.MUI_CLI_CHECKOUT_ROOT = checkoutRoot ?? '';
  process.env.MUI_CLI_RENDERS_DIR = rendersDir();
  process.env.MUI_CLI_DEMOS_DIR = demosDir();
  pruneUnused();
  const viteCache = viteCacheFor(buildKey(hostRoot, materialDir, checkoutRoot));
  process.env.MUI_CLI_VITE_CACHE = viteCache.dir;
  const normalizePath = viteModule.normalizePath ?? viteModule.default?.normalizePath;
  const checkoutPrefix = checkoutRoot ? `${normalizePath(checkoutRoot)}/` : null;
  const loadedSource = new Map();
  const mtimeOf = (file) => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? null;
  let vite;
  let browser;
  try {
    vite = await createServer({
      root: HARNESS_DIR,
      configFile: path.join(HARNESS_DIR, 'vite.config.mjs'),
      logLevel: 'silent',
      plugins: checkoutPrefix
        ? [
            {
              name: 'mui-cli-checkout-source',
              load(id) {
                const file = id.split('?')[0];
                if (file.startsWith(checkoutPrefix) && !file.includes('/node_modules/')) {
                  loadedSource.set(file, mtimeOf(file));
                }
                return null;
              },
            },
          ]
        : [],
      server: { host: '127.0.0.1', port: 0, strictPort: false },
    });
    await vite.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  } catch (err) {
    await vite?.close().catch(() => {});
    viteCache.release();
    throw err;
  }
  const port = vite.httpServer.address().port;
  const pool = new Map();
  const pages = new Set();
  const seen = new Map();

  /** Source files under the theme dirs (a theme imports its siblings: tokens, palettes). */
  const themeFiles = () => {
    const out = [];
    const walk = (dir, depth) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (depth < 6 && !['node_modules', '.git', 'dist', 'build'].includes(entry.name) && !entry.name.startsWith('.')) {
            walk(file, depth + 1);
          }
        } else if (/\.(m?[jt]sx?|json)$/.test(entry.name)) {
          out.push(file);
        }
      }
    };
    themeDirs.filter((d) => fs.existsSync(d)).forEach((d) => walk(d, 0));
    return out;
  };

  /**
   * Before a run on a warm page: when a theme file (or anything next to it) changed since the last run, drop those
   * modules from Vite and mark every page stale — a page keeps the modules it imported, so it would render the old
   * theme. A stale page reloads at its next new render, never in the middle of one.
   */
  async function ready(page, cfg = {}) {
    const changed = [];
    for (const file of themeFiles()) {
      const mtime = fs.statSync(file).mtimeMs;
      if (seen.has(file) && seen.get(file) !== mtime) {
        changed.push(file);
      }
      seen.set(file, mtime);
    }
    for (const [file, mtime] of loadedSource) {
      if (mtimeOf(file) !== mtime) {
        loadedSource.delete(file);
        changed.push(file);
      }
    }
    if (changed.length) {
      for (const file of changed) {
        for (const mod of vite.moduleGraph.getModulesByFile(file) ?? []) {
          vite.moduleGraph.invalidateModule(mod);
        }
      }
      pages.forEach((p) => {
        p.muiStale = true;
      });
    }
    // a call continuing a held render (measure, resume, the gate's later steps) must keep the page it rendered on
    const continuing = cfg.resume || cfg.measureSnapshot || cfg.measureHeld || ['touch', 'ring', 'content', 'done', 'count'].includes(cfg.gate);
    if (page.muiStale && !continuing) {
      page.muiStale = false;
      await page.goto(`http://127.0.0.1:${port}/capture.html`).catch(() => page.goto(`http://127.0.0.1:${port}/capture.html`));
      await page.waitForFunction(() => typeof window.__runCapture === 'function');
    }
  }
  const keyOf = ({ colorScheme = null, scale = 1, width = 900 }) => `${colorScheme}|${scale}|${width}`;

  async function acquire(opts) {
    const key = keyOf(opts);
    const idle = pool.get(key)?.pop();
    if (idle) {
      return { page: idle, key };
    }
    const page = await browser.newPage({ viewport: { width: opts.width ?? 900, height: 700 }, deviceScaleFactor: opts.scale ?? 1 });
    if (opts.colorScheme) {
      await page.emulateMedia({ colorScheme: opts.colorScheme });
    }
    // renders never reach the network: outside images load at different times (or never, offline), so they are left out
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
    // every pooled page behaves as the focused one, so keyboard focus works on several pages at once
    await (await cdpOf(page)).send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.goto(`http://127.0.0.1:${port}/capture.html`);
    await page.waitForFunction(() => typeof window.__runCapture === 'function');
    pages.add(page);
    return { page, key };
  }

  async function release({ page, key }) {
    try {
      if (page.muiCdp) {
        await page.muiCdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
        await page.muiCdp.send('Emulation.setEmulatedMedia', { media: '', features: [] });
      }
      await clearRenders(page);
      await page.evaluate((attribute) => document.documentElement.removeAttribute(attribute), facts().colorSchemeAttribute);
      pool.set(key, [...(pool.get(key) ?? []), page]);
    } catch {
      pages.delete(page);
      await page.close().catch(() => {});
    }
  }

  async function close() {
    await browser.close().catch(() => {});
    await vite.close().catch(() => {});
    viteCache.release();
  }

  return { port, themeDirs, acquire, release, close, ready };
}
