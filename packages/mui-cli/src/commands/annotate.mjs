export function registerAnnotate(program) {
  program
    .command('annotate <component>')
    .description('Render a component with its measurements drawn on it (size, padding, gap, icon) → PNG; reports label collisions')
    .option('--props <k=v,…>', 'the variant to render (e.g. size=small,variant=outlined)')
    .option('--slot <name>', 'annotate this slot instead of the root')
    .option('--aspects <list>', 'height, width, padding, gap, icon (comma list; default height,padding,gap,icon)')
    .option('--routes <file>', 'JSON of label routes keyed by height, width, padding-block, padding-inline, gap, icon (e.g. {"padding-block": {"gutter": "right", "shift": 20}}); pinned labels keep their place')
    .option('--theme <file>', 'render under this theme module (default-exports createTheme options)')
    .option('--scheme <light|dark>', 'annotation colors for a light or dark page', 'light')
    .option('--pkg-version <version|url>', 'render with this @mui/material instead of the project\'s: an exact version (9.3.0) or a pinned PR build (https://pkg.pr.new/mui/material-ui/@mui/material@<commit>); installed once into ~/.cache/mui-cli')
    .option('--demo <file|link>', 'render this demo (default export) instead of a generated <Component>: a local .tsx/.jsx or a GitHub link to one; a link pinned to a mui/material-ui commit also sets --pkg-version to that commit\'s PR build. Needed for a component newer than this CLI\'s data')
    .option('--strict', 'exit 1 when labels collide')
    .option('--shot <file>', 'screenshot output path')
    .action((...args) => import('./annotate.run.mjs').then((m) => m.run(program, ...args)));
}
