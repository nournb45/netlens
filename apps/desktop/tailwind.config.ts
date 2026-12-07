import type { Config } from 'tailwindcss'

// Design system NetLens : palette "DevTools professionnel", thème sombre par défaut.
// Les couleurs sont dupliquées en variables CSS (voir src/renderer/src/styles/theme.css)
// pour permettre la bascule clair/sombre sans recompiler Tailwind.
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: 'var(--nl-bg)',
          surface: 'var(--nl-surface)',
          elevated: 'var(--nl-elevated)'
        },
        border: {
          DEFAULT: 'var(--nl-border)'
        },
        accent: {
          DEFAULT: 'var(--nl-accent)',
          secondary: 'var(--nl-accent-secondary)'
        },
        success: 'var(--nl-success)',
        warning: 'var(--nl-warning)',
        danger: 'var(--nl-danger)',
        text: {
          DEFAULT: 'var(--nl-text)',
          muted: 'var(--nl-text-muted)',
          subtle: 'var(--nl-text-subtle)'
        }
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      spacing: {
        4.5: '1.125rem'
      },
      borderRadius: {
        sm: '8px',
        md: '10px',
        lg: '12px'
      },
      boxShadow: {
        subtle: '0 1px 2px 0 rgba(0,0,0,0.3)',
        float: '0 8px 24px -4px rgba(0,0,0,0.45)'
      },
      transitionDuration: {
        150: '150ms',
        200: '200ms'
      }
    }
  },
  plugins: []
} satisfies Config
