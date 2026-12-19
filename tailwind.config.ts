import type { Config } from 'tailwindcss';

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

/** Replaces, rather than extends, Tailwind's palette, so only brand tokens exist. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ink: token('ink'),
      graphite: token('graphite'),
      hairline: token('hairline'),
      fog: token('fog'),
      paper: token('text'),
      glass: token('glass'),
      metal: token('metal'),
      plastic: token('plastic'),
      kraft: token('paper'),
      unsure: token('unsure'),
      correct: token('correct'),
      wrong: token('wrong'),
      focus: token('focus'),
    },
    fontFamily: {
      display: ['"Instrument Serif"', 'Georgia', 'serif'],
      sans: ['"Inter Tight Variable"', 'system-ui', 'sans-serif'],
      mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'monospace'],
    },
    borderRadius: { none: '0', sm: '2px', DEFAULT: '4px', full: '9999px' },
    extend: {
      fontSize: {
        label: ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.08em' }],
        hero: ['clamp(2.75rem, 9vw, 7rem)', { lineHeight: '0.98', letterSpacing: '-0.02em' }],
        title: ['clamp(2.25rem, 5vw, 4rem)', { lineHeight: '1.02', letterSpacing: '-0.015em' }],
        heading: ['clamp(1.5rem, 2.6vw, 2.125rem)', { lineHeight: '1.12', letterSpacing: '-0.01em' }],
        material: ['clamp(4.5rem, 22vw, 11rem)', { lineHeight: '0.86', letterSpacing: '-0.035em' }],
      },
    },
  },
} satisfies Config;
