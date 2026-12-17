/* eslint-disable @typescript-eslint/no-require-imports -- script CommonJS para correr pruebas locales fuera de Next */
// Corre una prueba local en TypeScript fuera de Next, sin red ni base.
// Uso: node pruebas/correr.cjs pruebas/admin/prueba-guard-admin.ts
const path = require("node:path");
const raiz = path.resolve(__dirname, "..");
const vacio = path.join(__dirname, "apoyo/server-only.cjs");
const jiti = require(path.join(raiz, "node_modules/jiti"))(raiz + "/", {
  alias: { "@": path.join(raiz, "src"), "server-only": vacio },
  // Componentes .tsx (pruebas/marca): JSX con el runtime automático de React.
  jsx: { runtime: "automatic" },
});
jiti(path.resolve(process.argv[2]));
