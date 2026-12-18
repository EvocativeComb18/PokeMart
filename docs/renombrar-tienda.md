# Cómo cambiar el nombre de la tienda

El nombre, el dominio y el texto de "tienda independiente" están en **un solo
archivo**: `src/config/marca.ts`. De ahí los leen:
- la barra y el pie;
- los títulos de todas las páginas, la metadata y Open Graph;
- los tres correos (pago, pago en proceso, envío);
- la descripción de la orden de Mercado Pago;
- las páginas legales e informativas;
- el nombre accesible del emblema;
- robots.txt y sitemap.xml.

Una prueba (`pruebas/marca/prueba-marca.ts`) falla si alguien vuelve a
escribir el nombre a mano en otro archivo de `src/`.

**No se pierde nada al renombrar:**
- **carritos:** la clave del navegador es neutral (`tienda.carrito.v1`);
  los carritos guardados con el nombre anterior se mueven solos;
- **pedidos sin pagar:** la cookie también es neutral (`pedido_pendiente`).

## Pasos (unos 15 minutos)

### 1. El código (5 minutos)

1. Abre `src/config/marca.ts` y cambia:
   - `nombre`: el nombre nuevo, tal como se debe ver (por ejemplo
     `"Carta Viva"`);
   - `lema`: la frase del título de inicio (si cambia);
   - `descripcion`: la descripción para buscadores (si menciona el nombre o
     cambia el enfoque);
   - `dominio`: el dominio nuevo **sin** `https://` (por ejemplo
     `"cartaviva.mx"`), o déjalo en `null` si todavía no hay. Ojo: el dominio
     NO decide las URLs (salen de `NEXT_PUBLIC_SITE_URL`); solo sirve para
     que el build de producción compruebe que `NEXT_PUBLIC_SITE_URL` sea
     `https://<dominio>`. Si cambias uno, cambia el otro (PRODUCCION.md,
     sección 12). Si cambia el dominio, cambia también
     `correoContacto` en `src/config/negocio.ts`.
2. **Emblema:** `src/components/emblema.tsx` dibuja una letra (hoy una "P").
   Si el nombre nuevo empieza con otra letra, cambia el dibujo (el `path` del
   SVG) o pídemelo. El emblema debe seguir siendo **original**: nada que imite
   logotipos, símbolos ni personajes de Pokémon o Nintendo.
3. Si el nombre viejo sale en el ícono de la pestaña (`src/app/favicon.ico`),
   cámbialo también.
4. Corre las pruebas y el build:
   ```
   node pruebas/correr.cjs pruebas/marca/prueba-marca.ts
   sh pruebas/todas.sh
   npm run lint && npm run typecheck && npm run build
   ```
   `prueba-marca.ts` revisa que el nombre nuevo salga en correos, Mercado
   Pago, títulos, pie y emblema, y que el nombre viejo ya no esté escrito en
   ningún archivo de `src/`.
5. Haz commit y despliega.

### 2. Fuera del código (10 minutos, en cada ambiente: vista previa y producción)

| Dónde | Qué cambiar |
|---|---|
| **Vercel → Settings → Environment Variables** | `CORREO_REMITENTE`: el nombre visible del remitente (por ejemplo `Carta Viva <pedidos@cartaviva.mx>`). Si cambia el dominio: `NEXT_PUBLIC_SITE_URL` (con `https://`). Después, **vuelve a desplegar** para que tomen efecto. |
| **Vercel → Settings → Domains** | Agrega el dominio nuevo (si cambia) y deja el viejo redirigiendo al nuevo por un tiempo. |
| **Resend → Domains** | Verifica el dominio nuevo (si el remitente cambia de dominio). Mantén **apagado** el seguimiento de clics y aperturas. |
| **Mercado Pago → Tus integraciones → Webhooks** | Si cambia el dominio: la URL del webhook pasa a `https://<dominio nuevo>/api/mercadopago/webhook` (evento "Order (Mercado Pago)"). La clave secreta no cambia. |
| **Mercado Pago → nombre de la cuenta / "nombre en el resumen de la tarjeta"** | Que el comprador reconozca el cargo con el nombre nuevo (lo cambia Javi en su cuenta). |
| **Supabase → Authentication → URL Configuration** | Si cambia el dominio: `Site URL` y `Redirect URLs` del panel de admin. |

### 3. Textos y avisos

- Las páginas legales toman el nombre nuevo solas. El **responsable** de los
  datos (razón social de Javi, en `src/config/negocio.ts`) no cambia con el
  nombre comercial.
- Revisa con la persona abogada si el cambio de nombre comercial obliga a
  avisar algo a los clientes con pedidos en curso.
- `CLAUDE.md` y los documentos de `docs/` mencionan el nombre en su
  descripción: actualízalos para que nadie se confunda (no afectan al sitio).

## Qué NO hay que cambiar

- La clave del carrito ni el nombre de la cookie (son neutrales).
- La base de datos: ninguna tabla ni función guarda el nombre de la tienda.
- El bucket de fotos (`productos`).
