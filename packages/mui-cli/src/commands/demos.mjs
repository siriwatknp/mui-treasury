export function registerDemos(program) {
  program
    .command('demos <name> [rest...]')
    .description(
      'Docs demos for a component or MUI X product: the list, one demo\'s source, or several composed into ONE runnable file (e.g. `demos Button BasicButtons --js`, `demos Button BasicButtons,OutlinedButtons`, `demos Button:BasicButtons Chip:BasicChips`, `demos DataGrid QuickFilteringGrid`)',
    )
    .option('--js', 'the docs\' own JavaScript version')
    .option('--copy', 'copy the source to the clipboard instead of printing')
    .option('--theme <file>', 'compose and wrap in ThemeProvider(createTheme(<file>)), imported relative to the output')
    .option('-o, --out <file>', 'compose and write the file, with the data files the demos import next to it (default: stdout)')
    .option(
      '--build <spec>',
      'whose docs demos to read: project (the docs its @mui/material ships, 9.5.0 and later), cli (this CLI\'s copy of the Material UI docs), checkout (the material-ui or mui-x clone you are in, from source), an exact version (9.6.0) or a pinned PR build (https://pkg.pr.new/mui/material-ui/@mui/material@<commit>). Default: "mui-cli".build in package.json, else the clone you are in, else the project install. A build without docs, and MUI X outside a mui-x clone, fall back to the CLI copy; composing always uses the CLI copy',
    )
    .action((...args) => import('./demos.run.mjs').then((m) => m.run(program, ...args)));
}
