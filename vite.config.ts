import { readFileSync, readdirSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

const COMMENT = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;

/** 소스에 적힌 글자만 담은 Jua를 요청한다. 문구를 고치면 다음 빌드에 저절로 맞춰진다. */
function uiFont(): Plugin {
  return {
    name: "ui-font",
    transformIndexHtml() {
      const used = new Set(Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)));
      for (const file of readdirSync("src", { recursive: true, encoding: "utf8" })) {
        if (!/\.tsx?$/.test(file)) continue;
        const code = readFileSync(`src/${file}`, "utf8").replace(COMMENT, "");
        for (const char of code) if (char > "~") used.add(char);
      }
      const text = encodeURIComponent([...used].sort().join(""));
      return [
        {
          tag: "link",
          attrs: {
            rel: "stylesheet",
            href: `https://fonts.googleapis.com/css2?family=Jua&display=swap&text=${text}`,
          },
          injectTo: "head",
        },
      ];
    },
  };
}

export default defineConfig({
  // GitHub Pages처럼 하위 주소에 올려도, 도메인 맨 위에 올려도 열리게 한다
  base: "./",
  plugins: [react(), tailwindcss(), tsconfigPaths(), uiFont()],
  build: {
    rollupOptions: {
      output: {
        // 게임만 고쳐 다시 올렸을 때 React는 다시 받지 않게 한다
        manualChunks: { react: ["react", "react-dom", "react-dom/client"] },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5174,
  },
});
