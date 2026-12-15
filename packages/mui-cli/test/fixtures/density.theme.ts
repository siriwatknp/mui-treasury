export default {
  cssVariables: true,
  density: { touchTarget: '32px', spacing: { xxSmall: '4px' } },
  components: {
    MuiIconButton: {
      styleOverrides: {
        root: {
          '--_restY': 'calc((var(--mui-density-touchTarget, 32px) - 24px) / 2)',
          boxSizing: 'border-box',
          height: 'var(--mui-density-touchTarget, 32px)',
          width: 'var(--mui-density-touchTarget, 32px)',
          paddingBlock: 'var(--_restY)',
          paddingInline: 'var(--mui-density-spacing-xxSmall, 4px)',
        },
      },
    },
  },
};
