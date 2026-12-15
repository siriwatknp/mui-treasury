export default {
  components: {
    MuiIconButton: {
      styleOverrides: {
        root: {
          '--_restY': 'calc((var(--density-touchTarget, 32px) - 24px) / 2)',
          boxSizing: 'border-box',
          height: 'var(--density-touchTarget, 32px)',
          width: 'var(--density-touchTarget, 32px)',
          paddingBlock: 'var(--_restY)',
          paddingInline: 'var(--density-spacing-xxSmall, 4px)',
        },
      },
    },
  },
};
