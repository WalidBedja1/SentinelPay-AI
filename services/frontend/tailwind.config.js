/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        sentinel: {
          bg: "#0b1120",
          panel: "#131c31",
          border: "#233047",
          approved: "#22c55e",
          blocked: "#ef4444",
          accent: "#38bdf8",
        },
      },
    },
  },
  plugins: [],
};
