// ✅ PRODUCTOS REALES: stock que sí existe (dato de Javi, 2026-11-29).
//
// Este archivo sirve para ver la tienda con la fuente `local` y como
// referencia para cargarlos en Supabase (por el panel admin o con un INSERT
// revisado a mano). Cuando la fuente sea `supabase`, estos datos ya no se usan.
//
// Antes de cargarlos de verdad, confirmar todo lo marcado con:
//   // PRECIO PROVISIONAL
//   // IDIOMA POR CONFIRMAR
//
// Fotos: guarda las imágenes en public/productos/ y agrega su ruta en `fotos`,
// por ejemplo: fotos: ["/productos/etb-mega-evolution-gardevoir-1.jpg"].

import type { ProductoSellado } from "@/types/producto";

export const PRODUCTOS_REALES: ProductoSellado[] = [
  {
    id: "00000000-0000-4000-8000-000000001001",
    slug: "etb-mega-evolution-gardevoir",
    tipo: "producto_sellado",
    nombre: "ETB Mega Evolution Gardevoir",
    edicion: "Mega Evolution",
    rareza: null,
    estado: "Sellado",
    idioma: "Español", // IDIOMA POR CONFIRMAR
    precioCentavos: 129900, // PRECIO PROVISIONAL
    cantidad: 8,
    descripcion: "",
    fotos: [],
    activa: true,
    createdAt: "2026-11-29T18:00:04.000Z",
    updatedAt: "2026-11-29T18:00:04.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000001002",
    slug: "etb-mega-evolution-lucario",
    tipo: "producto_sellado",
    nombre: "ETB Mega Evolution Lucario",
    edicion: "Mega Evolution",
    rareza: null,
    estado: "Sellado",
    idioma: "Español", // IDIOMA POR CONFIRMAR
    precioCentavos: 129900, // PRECIO PROVISIONAL
    cantidad: 8,
    descripcion: "",
    fotos: [],
    activa: true,
    createdAt: "2026-11-29T18:00:03.000Z",
    updatedAt: "2026-11-29T18:00:03.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000001003",
    slug: "tin-mega-evolution",
    tipo: "producto_sellado",
    nombre: "Tin Mega Evolution",
    edicion: "Mega Evolution",
    rareza: null,
    estado: "Sellado",
    idioma: "Español", // IDIOMA POR CONFIRMAR
    precioCentavos: 44900, // PRECIO PROVISIONAL
    cantidad: 20,
    descripcion: "",
    fotos: [],
    activa: true,
    createdAt: "2026-11-29T18:00:02.000Z",
    updatedAt: "2026-11-29T18:00:02.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000001004",
    slug: "booster-bundle-mega-evolution",
    tipo: "producto_sellado",
    nombre: "Booster Bundle Mega Evolution",
    edicion: "Mega Evolution",
    rareza: null,
    estado: "Sellado",
    idioma: "Español", // IDIOMA POR CONFIRMAR
    precioCentavos: 64900, // PRECIO PROVISIONAL
    cantidad: 20,
    descripcion: "",
    fotos: [],
    activa: true,
    createdAt: "2026-11-29T18:00:01.000Z",
    updatedAt: "2026-11-29T18:00:01.000Z",
  },
];
