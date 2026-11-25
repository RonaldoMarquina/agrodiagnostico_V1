/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        agro: {
          primary: '#2E7D32',
          'primary-dark': '#1B5E20',
          'primary-soft': '#E8F5E9',
          bg: '#F6F8F5',
          surface: '#FFFFFF',
          ink: '#1F2A24',
          muted: '#5B6B61',
          border: '#D5DDD3',
          warn: '#8A5300',
          'warn-bg': '#FFF3D6',
          error: '#C62828',
          'error-bg': '#FDECEC',
          info: '#1565C0',
          'info-bg': '#E8F1FB',
        },
      },
      fontFamily: {
        sans: [
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
      },
      borderRadius: {
        agro: '12px',
      },
      minHeight: {
        touch: '44px',
      },
      minWidth: {
        touch: '44px',
      },
    },
  },
  plugins: [],
};
