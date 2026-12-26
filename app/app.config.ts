export default defineAppConfig({
  ui: {
    colors: {
      primary: 'blue',
      secondary: 'slate',
      success: 'emerald',
      info: 'sky',
      warning: 'amber',
      error: 'red',
      neutral: 'slate',
    },
    button: {
      slots: { base: 'rounded-md font-medium' },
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
    skeleton: { base: 'rounded-md motion-reduce:animate-none' },
  },
})
