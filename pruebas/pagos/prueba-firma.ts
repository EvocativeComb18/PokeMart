// Prueba local (datos falsos, sin red ni base). Uso: node pruebas/correr.cjs pruebas/pagos/prueba-firma.ts
// Solo se acepta data.id EN MINÚSCULAS (confirmado en la prueba real).
import { createHmac } from "node:crypto";
import { verificarFirma } from "@/lib/mercadopago/firma";
let f = 0; const ok = (c: boolean, n: string) => { console.log((c ? "OK    " : "FALLA ") + n); if (!c) f++; };
const sec = "secreto_de_prueba"; const ts = "1700000000"; const rid = "req-1";
const firmar = (id: string, s = sec) => createHmac("sha256", s).update(`id:${id};request-id:${rid};ts:${ts};`).digest("hex");
const d = (id: string, v1: string, s = sec) => ({ xSignature: `ts=${ts},v1=${v1}`, xRequestId: rid, dataId: id, secreto: s });
ok(verificarFirma(d("ORD01ABC", firmar("ord01abc"))), "id con mayúsculas firmado en minúsculas -> válida");
ok(!verificarFirma(d("ORD01ABC", firmar("ORD01ABC"))), "id firmado tal cual (con mayúsculas) -> inválida (ya no se acepta)");
ok(verificarFirma(d("ord01abc", firmar("ord01abc"))), "id ya en minúsculas -> válida");
ok(!verificarFirma(d("ORD01ABC", firmar("ord01abc"), "otra")), "otra clave -> inválida");
ok(!verificarFirma(d("ORD01ABC", "a".repeat(64))), "firma inventada -> inválida");
ok(!verificarFirma({ ...d("ORD01ABC", firmar("ord01abc")), xSignature: null }), "sin cabecera x-signature -> inválida");
ok(!verificarFirma(d("ORD01ABC", firmar("ord01abc"), "")), "sin clave secreta configurada -> inválida");
ok(!verificarFirma(d("ORD01ABD", firmar("ord01abc"))), "otro id de orden -> inválida");
console.log(f ? `${f} FALLA(S)` : "TODAS OK"); process.exit(f ? 1 : 0);
