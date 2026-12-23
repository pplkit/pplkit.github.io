import monokai from "@shikijs/themes/monokai";

// Share Monokai's token rules across languages and adjust contrast at build time.
export const codeThemes = {
  light: {
    ...monokai,
    name: "monokai-light",
    type: "light" as const,
    colorReplacements: {
      "#272822": "#fffdf6",
      "#f8f8f2": "#332f2f",
      "#88846f": "#706c60",
      "#e6db74": "#876300",
      "#f92672": "#bc1056",
      "#ae81ff": "#7541bc",
      "#66d9ef": "#006c82",
      "#a6e22e": "#487300",
      "#fd971f": "#a34504",
      "#f44747": "#c2233b",
      "#cfcfc2": "#58564c",
      "#75715e": "#6b695b",
      "#ae81ffa0": "#7946b6",
      "#6796e6": "#265c98",
      "#cd9731": "#895907",
      "#b267e6": "#8634a6",
    },
  },
  dark: {
    ...monokai,
    colorReplacements: {
      "#88846f": "#aba793",
      "#75715e": "#a29d87",
      "#f92672": "#ff528b",
      "#f44747": "#ff6262",
      "#ae81ffa0": "#ae81ff",
      "#b267e6": "#bb95ff",
    },
  },
};
