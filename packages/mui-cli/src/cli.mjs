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

const PUBLIC = [registerDoctor, registerDemos, registerInstall, registerAnnotate];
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

const firstWord = (argv) => argv.slice(2).find((a) => !a.startsWith('-'));

function expandAlias(argv, commands) {
  const i = argv.findIndex((a, n) => n >= 2 && !a.startsWith('-'));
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
  const held = firstWord(argv);
  if (!experimental && Object.hasOwn(EXPERIMENTAL, held)) {
    console.error(`\`mui ${held}\` is experimental: set MUI_CLI_EXPERIMENTAL=1 to use it`);
    process.exitCode = 1;
    return;
  }
  PUBLIC.forEach((register) => register(program));
  if (experimental) {
    Object.values(EXPERIMENTAL).forEach((register) => register(program));
  }
  const commands = new Set([...program.commands.map((c) => c.name()), 'help']);
  program.parseAsync(expandAlias(argv, commands)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
