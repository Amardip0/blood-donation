export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        burgundy: {
          DEFAULT: "#790B13",
          dark: "#4A060B",
          deep: "#220407",
          light: "#A3121E"
        },
        ivory: {
          DEFAULT: "#FFF0DC",
          muted: "#D9C3AE",
          lightBg: "#FFF7EC",
          cream: "#F9EAD6"
        },
        critical: "#D71927",
        mint: "#10B981",
        whatsapp: "#22C55E"
      }
    }
  },
  plugins: []
};
