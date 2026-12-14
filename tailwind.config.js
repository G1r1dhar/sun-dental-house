/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        dental: {
          blue: "#0288D1",
          hover: "#0277BD",
          navy: "#064E78",
          ice: "#E0F2FE",
          page: "#F8FAFC",
          ink: "#0F172A",
          body: "#475569",
        },
        fontSize: {
          base: ["1.0625rem", { lineHeight: "1.6" }],
        },
      },
    },
  },
  plugins: [],
};
