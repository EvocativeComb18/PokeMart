// Prueba local (datos falsos, sin red ni base). Uso: node pruebas/correr.cjs pruebas/pagos/prueba-firma.ts
import { createHmac } from "node:crypto";
import { varianteFirma, verificarFirma } from "@/lib/mercadopago/firma";
let f = 0; const ok = (c: boolean, n: string) => { console.log((c ? "OK    " : "FALLA ") + n); if (!c) f++; };
const sec = "secreto_de_prueba"; const ts = "1700000000"; const rid = "req-1";
const firmar = (id: string) => createHmac("sha256", sec).update(`id:${id};request-id:${rid};ts:${ts};`).digest("hex");
const d = (id: string, v1: string, s = sec) => ({ xSignature: `ts=${ts},v1=${v1}`, xRequestId: rid, dataId: id, secreto: s });
ok(varianteFirma(d("ORD01ABC", firmar("ORD01ABC"))) === "tal_cual", "firmado tal cual -> tal_cual");
ok(varianteFirma(d("ORD01ABC", firmar("ord01abc"))) === "minusculas", "firmado en minúsculas -> minusculas");
ok(varianteFirma(d("ord01abc", firmar("ord01abc"))) === "tal_cual", "id ya en minúsculas -> tal_cual");
ok(varianteFirma(d("ORD01ABC", firmar("ORD01ABC"), "otra")) === null && !verificarFirma(d("ORD01ABC", firmar("ORD01ABC"), "otra")), "otra clave -> inválida");
ok(varianteFirma(d("ORD01ABC", "a".repeat(64))) === null, "firma inventada -> inválida");
ok(verificarFirma(d("ORD01ABC", firmar("ORD01ABC"))), "verificarFirma sigue igual");
console.log(f ? `${f} FALLA(S)` : "TODAS OK"); process.exit(f ? 1 : 0);
