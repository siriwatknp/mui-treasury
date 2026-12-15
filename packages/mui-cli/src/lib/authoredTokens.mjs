const SIDES = ['top', 'right', 'bottom', 'left'];
const LOGICAL = { 'block-start': 'top', 'block-end': 'bottom', 'inline-start': 'left', 'inline-end': 'right' };

function closingParen(text, open) {
  for (let i = open, depth = 0; i < text.length; i += 1) {
    if (text[i] === '(') {
      depth += 1;
    } else if (text[i] === ')') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return text.length;
}

function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    depth += char === '(' ? 1 : char === ')' ? -1 : 0;
    if (depth === 0 && (separator === ' ' ? /\s/.test(char) : char === separator)) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  return [...parts, current].map((part) => part.trim()).filter((part) => part || separator !== ' ');
}

function hasTopLevelOperator(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    depth += text[i] === '(' ? 1 : text[i] === ')' ? -1 : 0;
    if (depth === 0 && (/^\s[+-]\s/.test(text.slice(i, i + 3)) || text[i] === '*' || text[i] === '/')) {
      return true;
    }
  }
  return false;
}

const grouped = (text) => (hasTopLevelOperator(text) ? `(${text})` : text);

function unwrapped(text) {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  return trimmed.startsWith('(') && closingParen(trimmed, 0) === trimmed.length - 1 ? unwrapped(trimmed.slice(1, -1)) : trimmed;
}

/** `--density-spacing-xSmall` → `xSmall`, `--density-touchTarget` → `touchTarget`. */
export function tokenName(variable) {
  const spacing = /-spacing-(.+)$/.exec(variable);
  return spacing ? spacing[1] : variable.replace(/^--/, '').split('-').pop();
}

function rewrite(text, resolve, tokens) {
  let out = '';
  for (let i = 0; i < text.length; ) {
    const fn = /^([a-zA-Z-]*)\(/.exec(text.slice(i));
    if (!fn) {
      out += text[i];
      i += 1;
      continue;
    }
    const open = i + fn[1].length;
    const close = closingParen(text, open);
    const inner = text.slice(open + 1, close);
    if (fn[1] === 'var') {
      const [name, ...rest] = splitTopLevel(inner, ',');
      const fallback = rest.join(',');
      const own = resolve(name);
      if (own && !own.unset) {
        own.tokens.forEach((token) => tokens.add(token));
        out += grouped(own.text);
      } else if (own?.unset || name.startsWith('--_')) {
        out += fallback ? grouped(rewrite(fallback, resolve, tokens).trim()) : name;
      } else {
        tokens.add(tokenName(name));
        out += tokenName(name);
      }
    } else if (fn[1] === 'calc' || fn[1] === '') {
      out += grouped(rewrite(inner, resolve, tokens).trim());
    } else {
      out += `${fn[1]}(${rewrite(inner, resolve, tokens)})`;
    }
    i = close + 1;
  }
  return out;
}

/**
 * An authored value as token names: `calc(var(--density-touchTarget, 32px) + var(--density-spacing-xxSmall))` →
 * `{ text: 'touchTarget + xxSmall', tokens: ['touchTarget', 'xxSmall'] }`. Fallbacks and `calc()` go; units like `lh`
 * and plain numbers stay. A variable for which `resolve(name)` returns `{ text, tokens }` is replaced by that expression;
 * one it reports `{ unset: true }`, and a private variable (`--_restY`) it returns null for, gives way to its fallback;
 * any other variable is a token.
 */
export function tokenText(value, resolve = () => null) {
  const tokens = new Set();
  return { text: unwrapped(rewrite(value, resolve, tokens)), tokens: [...tokens] };
}

function expand(name, value) {
  const box = /^(padding|margin)(?:-(block|inline))?$/.exec(name);
  if (box) {
    const parts = splitTopLevel(value, ' ');
    const [prop, axis] = [box[1], box[2]];
    if (axis) {
      const [start, end = start] = parts;
      return axis === 'block' ? [[`${prop}-top`, start], [`${prop}-bottom`, end]] : [[`${prop}-left`, start], [`${prop}-right`, end]];
    }
    const [top, right = top, bottom = top, left = right] = parts;
    return [[`${prop}-top`, top], [`${prop}-right`, right], [`${prop}-bottom`, bottom], [`${prop}-left`, left]];
  }
  const logical = /^(padding|margin)-(block|inline)-(start|end)$/.exec(name);
  if (logical) {
    return [[`${logical[1]}-${LOGICAL[`${logical[2]}-${logical[3]}`]}`, value]];
  }
  if (name === 'gap') {
    const [row, column = row] = splitTopLevel(value, ' ');
    return [['row-gap', row], ['column-gap', column]];
  }
  return [[name, value]];
}

/**
 * The winning declaration per property, from declarations in cascade order (Chrome's matched rules, lowest first,
 * then the inline style). Shorthands are split here: Chrome leaves a shorthand's longhands empty when it uses `var()`.
 */
export function winningDeclarations(declarations) {
  const won = new Map();
  for (const { name, value, important } of declarations) {
    const text = value.replace(/\s*!important\s*$/, '').trim();
    if (!text) {
      continue;
    }
    for (const [prop, part] of expand(name, text)) {
      if (!won.get(prop)?.important || important) {
        won.set(prop, { value: part, important: Boolean(important) });
      }
    }
  }
  return new Map([...won].map(([prop, { value }]) => [prop, value]));
}

const usesVariable = (value) => value !== undefined && value.includes('var(');

/**
 * What the CSS says for one claim, as token text: a string for size, gap's axis and icon; per side for padding and
 * margin. Only a value that names a token gets text. `styles` = { levels: [own, parent, …, root] winning-declaration
 * Maps, computed: { prop: px } }. A variable set on the root element is a token; one the component sets on itself or a
 * parent, and every private one, is replaced by its own expression; one set nowhere gives way to its fallback, as in the
 * browser.
 */
export function claimText(claim, styles) {
  if (!styles) {
    return undefined;
  }
  const { levels, computed } = styles;
  const root = levels.length - 1;
  const textAt = (value, level, seen = new Set()) =>
    tokenText(value, (name) => {
      const at = levels.findIndex((declared, i) => i >= level && declared.has(name));
      if (at === -1) {
        return { unset: true };
      }
      const isToken = !name.startsWith('--_') && at === root;
      return seen.has(name) || isToken ? null : textAt(levels[at].get(name), at, new Set([...seen, name]));
    });
  const named = (value, level) => {
    if (!usesVariable(value)) {
      return undefined;
    }
    const { text, tokens } = textAt(value, level);
    return tokens.length ? text : undefined;
  };
  const own = (prop) => named(levels[0].get(prop), 0);

  if (claim.aspect === 'padding' || claim.aspect === 'margin') {
    const measured = claim.side ? [claim.side] : claim.axis === 'inline' ? ['left', 'right'] : claim.axis === 'block' ? ['top', 'bottom'] : SIDES;
    const sides = Object.fromEntries(measured.map((side) => [side, own(`${claim.aspect}-${side}`)]).filter(([, text]) => text !== undefined));
    return Object.keys(sides).length ? sides : undefined;
  }
  if (claim.aspect === 'gap') {
    const axes = { row: own('row-gap'), column: own('column-gap') };
    return axes.row || axes.column ? axes : undefined;
  }
  if (claim.aspect === 'icon') {
    const height = levels[0].get('height');
    if (height !== undefined && height !== '1em') {
      return named(height, 0);
    }
    const at = levels.findIndex((declared) => declared.has('font-size') && declared.get('font-size') !== 'inherit');
    return at === -1 ? undefined : named(levels[at].get('font-size'), at);
  }
  if (claim.aspect === 'size') {
    const dimension = claim.axis === 'inline' ? 'width' : 'height';
    const [start, end] = claim.axis === 'inline' ? ['left', 'right'] : ['top', 'bottom'];
    const extras = ['padding', 'border'].flatMap((box) => [start, end].map((side) => parseFloat(computed[box === 'border' ? `border-${side}-width` : `padding-${side}`]) || 0));
    if (computed['box-sizing'] !== 'border-box' && extras.some((px) => px > 0)) {
      return undefined;
    }
    const minimum = levels[0].get(`min-${dimension}`);
    if (minimum !== undefined && computed[`min-${dimension}`] === computed[dimension]) {
      return named(minimum, 0);
    }
    return own(dimension);
  }
  return undefined;
}
