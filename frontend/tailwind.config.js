/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        spotter: {
          950: "#062026",
          900: "#0B323A",
          800: "#104550",
          700: "#165C6B",
          600: "#1E788B",
          500: "#2596AD",
          100: "#E4F4F7",
          50: "#F2FAFB",
        },
      },
    },
  },
  plugins: [],
};
