export default defineAppConfig({
  ui: {
    colors: {
      primary: 'neutral',
      secondary: 'neutral',
      success: 'emerald',
      info: 'sky',
      warning: 'amber',
      error: 'red',
      neutral: 'neutral',
    },
    button: {
      slots: { base: 'rounded-md font-medium' },
      compoundVariants: [
        {
          color: 'primary',
          variant: 'solid',
          class: 'bp-primary-action bg-catalog-primary text-catalog-primary-foreground hover:bg-catalog-primary/90 active:bg-catalog-primary/80 disabled:bg-catalog-primary aria-disabled:bg-catalog-primary',
        },
        {
          color: 'primary',
          variant: 'link',
          class: 'hover:text-catalog-primary active:text-catalog-primary hover:underline',
        },
        {
          color: 'primary',
          variant: ['outline', 'ghost'],
          class: 'hover:bg-catalog-hero active:bg-catalog-hero',
        },
      ],
      defaultVariants: { color: 'primary', variant: 'solid', size: 'md' },
    },
    card: {
      slots: { root: 'rounded-lg' },
      defaultVariants: { variant: 'outline' },
    },
    alert: {
      slots: { root: 'rounded-md' },
      defaultVariants: { color: 'info', variant: 'soft' },
    },
    input: { slots: { base: 'rounded-md' } },
    skeleton: { base: 'bg-catalog-border rounded-md motion-reduce:animate-none' },
  },
})
