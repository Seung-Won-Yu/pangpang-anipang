import { readFileSync, readdirSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

const COMMENT = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;

/** 화면에 나오는 문구가 적힌 폴더. 규칙과 상품 이름은 서버와 함께 쓰는 폴더에 있다 */
const WORDS = ["src", "functions/src/shared"];

/** 소스에 적힌 글자만 담은 Jua를 요청한다. 문구를 고치면 다음 빌드에 저절로 맞춰진다. */
function uiFont(): Plugin {
  return {
    name: "ui-font",
    transformIndexHtml() {
      const used = new Set(Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)));
      for (const folder of WORDS) {
        for (const file of readdirSync(folder, { recursive: true, encoding: "utf8" })) {
          if (!/\.tsx?$/.test(file)) continue;
          const code = readFileSync(`${folder}/${file}`, "utf8").replace(COMMENT, "");
          for (const char of code) if (char > "~") used.add(char);
        }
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
    // 작은 그림을 첫 스크립트에 끼워 넣지 않는다. 대부분 첫 화면에는 나오지 않는다
    assetsInlineLimit: 0,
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
