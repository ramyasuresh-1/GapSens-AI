import type { Config } from 'tailwindcss'

export default { content: ['./index.html', './src/**/*.{ts,tsx}'], theme: { extend: { colors: { brand: { cyan: '#67e8f9', navy: '#082f49' } } } }, plugins: [] } satisfies Config
