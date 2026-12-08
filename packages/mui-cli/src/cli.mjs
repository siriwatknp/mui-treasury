import { createRequire } from 'node:module';
import { Command } from './lib/args.mjs';
import { builtWith } from './lib/data.mjs';
import { registerDoctor } from './commands/doctor.mjs';
import { registerShowcase } from './commands/showcase.mjs';
import { registerDemos } from './commands/demos.mjs';
import { registerInstall } from './commands/install.mjs';
import { registerComponent } from './commands/component.mjs';
import { registerSearch } from './commands/search.mjs';
import { registerAnnotate } from './commands/annotate.mjs';
import { registerServer } from './commands/server.mjs';
import { registerCompileTheme } from './commands/compileTheme.mjs';
import { registerWizard } from './commands/wizard.mjs';
import { registerVerify } from './commands/verify.mjs';
import { registerDiff } from './commands/diff.mjs';
import { registerRecommend } from './commands/recommend.mjs';
import { resolveToken } from './lib/aliases.mjs';

const pkg = createRequire(import.meta.url)('../package.json');

const PUBLIC = { doctor: registerDoctor, demos: registerDemos, install: registerInstall, annotate: registerAnnotate };
const EXPERIMENTAL = {
  showcase: registerShowcase,
  component: registerComponent,
  search: registerSearch,
  server: registerServer,
  'compile-theme': registerCompileTheme,
  wizard: registerWizard,
  verify: registerVerify,
  diff: registerDiff,
  recommend: registerRecommend,
};

const commandIndex = (argv) => argv.findIndex((a, n) => n >= 2 && !a.startsWith('-'));

/** Why the command `argv` asks for is held back, or null. */
function heldBack(argv) {
  const i = commandIndex(argv);
  const word = argv[i] === 'help' ? argv[i + 1] : argv[i];
  if (Object.hasOwn(EXPERIMENTAL, word)) {
    return `\`mui ${word}\` is experimental: set MUI_CLI_EXPERIMENTAL=1 to use it`;
  }
  if (i !== -1 && !Object.hasOwn(PUBLIC, argv[i]) && argv[i] !== 'help' && resolveToken(argv[i])) {
    return `\`mui ${argv[i]}\` is short for the experimental \`mui component ${argv[i]}\`: set MUI_CLI_EXPERIMENTAL=1 to use it, or try \`mui demos ${argv[i]}\``;
  }
  return null;
}

function expandAlias(argv, commands) {
  const i = commandIndex(argv);
  if (i === -1 || commands.has(argv[i]) || !commands.has('component') || !resolveToken(argv[i])) {
    return argv;
  }
  return [...argv.slice(0, i), 'component', ...argv.slice(i)];
}

export function run(argv) {
  const program = new Command();
  program
    .name('mui')
    .description(pkg.description)
    .version(`${pkg.version} (data built with ${JSON.stringify(builtWith())})`)
    .option('--json', 'typed JSON envelope output')
    .showHelpAfterError();
  const experimental = process.env.MUI_CLI_EXPERIMENTAL === '1';
  const held = experimental ? null : heldBack(argv);
  if (held) {
    console.error(held);
    process.exitCode = 1;
    return;
  }
  Object.values(PUBLIC).forEach((register) => register(program));
  if (experimental) {
    Object.values(EXPERIMENTAL).forEach((register) => register(program));
  }
  const commands = new Set([...program.commands.map((c) => c.name()), 'help']);
  program.parseAsync(expandAlias(argv, commands)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
