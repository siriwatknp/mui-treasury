export function registerDemos(program) {
  program
    .command('demos <name> [rest...]')
    .description(
      'Docs demos for a component or MUI X product: the list, one demo\'s source, or several composed into ONE runnable file (e.g. `demos Button BasicButtons --js`, `demos Button BasicButtons,OutlinedButtons`, `demos Button:BasicButtons Chip:BasicChips`, `demos data-grid filtering QuickFilteringGrid`)',
    )
    .option('--js', 'the docs\' own JavaScript version')
    .option('--copy', 'copy the source to the clipboard instead of printing')
    .option('--theme <file>', 'compose and wrap in ThemeProvider(createTheme(<file>)), imported relative to the output')
    .option('-o, --out <file>', 'compose and write the file, with the data files the demos import next to it (default: stdout)')
    .action((...args) => import('./demos.run.mjs').then((m) => m.run(program, ...args)));
}
