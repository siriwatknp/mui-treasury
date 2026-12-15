import { BUILD_OPTION } from './buildOption.mjs';

export function registerAnnotate(program) {
  program
    .command('annotate <component>')
    .description('Render a component with its measurements drawn on it (size, padding, margin, gap, icon) → PNG; reports label collisions')
    .option('--props <k=v,…>', 'the variant to render (e.g. size=small,variant=outlined)')
    .option('--slot <name>', 'annotate this slot instead of the root')
    .option('--aspects <list>', 'height, width, padding, margin, gap, icon (comma list; default height,padding,gap,icon, plus margin when the component styles one)')
    .option('--routes <file>', 'JSON of label routes keyed by height, width, padding-block, padding-inline, margin-block, margin-inline, gap, icon (e.g. {"padding-block": {"gutter": "right", "shift": 20}}); pinned labels keep their place')
    .option('--theme <file>', 'render under this theme module (default-exports createTheme options)')
    .option('--font <source...>', 'the font a custom family of the theme renders with: an installed package (@fontsource/inter) or "Family=file" (.woff2/.ttf); repeatable')
    .option('--skip-font', 'render a custom theme font with its fallback fonts instead of failing')
    .option('--scheme <light|dark>', 'annotation colors for a light or dark page', 'light')
    .option(...BUILD_OPTION)
    .option('--demo <file|link>', 'render this demo (default export) instead of a generated <Component>: a local .tsx/.jsx or a GitHub link to one; a link pinned to a mui/material-ui commit renders that commit\'s PR build unless --build or "mui-cli".build in package.json picks another. Needed for a component newer than this CLI\'s data')
    .option('--tokens', 'label values with the theme tokens the CSS uses, as written (touchTarget + xxSmall (36px)) instead of px only')
    .option('--strict', 'exit 1 when labels collide')
    .option('--shot <file>', 'screenshot output path')
    .action((...args) => import('./annotate.run.mjs').then((m) => m.run(program, ...args)));
}
