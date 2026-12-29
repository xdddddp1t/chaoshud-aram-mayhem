/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  // CRITICAL: disable Preflight so legacy styles.css, v31-rewrite.css & OverlayView.jsx
  // keep 100% identical base layout, buttons, borders and margins with zero regressions.
  corePlugins: {
    preflight: false
  },
  theme: {
    extend: {
      colors: {
        ch: {
          canvas: 'var(--ch-canvas)',
          surface: 'var(--ch-surface)',
          card: 'var(--ch-card)',
          elevated: 'var(--ch-elevated)',
          subtle: 'var(--ch-subtle)',
          hover: 'var(--ch-hover)',
          border: 'var(--ch-border)',
          borderStrong: 'var(--ch-border-strong)',
          fg: 'var(--ch-fg)',
          secondary: 'var(--ch-secondary)',
          muted: 'var(--ch-muted)',
          accent: 'var(--ch-accent)',
          accentFg: 'var(--ch-accent-fg)',
          success: 'var(--ch-success)',
          warning: 'var(--ch-warning)',
          danger: 'var(--ch-danger)'
        },
        tier: {
          splus: 'var(--ch-tier-splus)',
          s: 'var(--ch-tier-s)',
          a: 'var(--ch-tier-a)',
          b: 'var(--ch-tier-b)',
          c: 'var(--ch-tier-c)',
          d: 'var(--ch-tier-d)'
        }
      },
      borderRadius: {
        'ch-card': 'var(--radius-card, 12px)',
        'ch-ctrl': 'var(--radius-ctrl, 8px)',
        'ch-pill': '9999px'
      },
      boxShadow: {
        'ch-popover': '0 18px 42px rgba(0, 0, 0, 0.65), 0 0 0 1px var(--ch-border-strong)',
        'ch-dialog': '0 24px 64px rgba(0, 0, 0, 0.72), 0 0 0 1px var(--ch-border-strong)',
        'ch-glow': '0 0 20px rgba(var(--ch-accent-rgb), 0.25)'
      }
    }
  },
  plugins: []
};
