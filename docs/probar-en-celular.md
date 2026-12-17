# Probar la tienda en tu celular (misma red Wi-Fi)

Sirve para ver cómo se ve y se usa la tienda en un teléfono real: tamaños,
botones, teclado de cada campo y que nada se salga de la pantalla.

## ⚠️ Antes de empezar (seguridad)

- **Solo en una red de confianza:** la de tu casa. **Nunca** en una red
  pública (café, escuela, aeropuerto): mientras esté abierto, cualquiera en
  esa red puede abrir tu servidor de desarrollo, que usa tu base de
  DESARROLLO.
- Es el servidor de **desarrollo** (`next dev`), no producción. No dejes la
  laptop así sin vigilar.
- **Ciérralo al terminar** (paso 5).
- Si macOS pregunta "¿Permitir que node acepte conexiones entrantes?", di
  **Permitir** solo si estás en tu red de casa.

## Pasos

1. **Detén** el `npm run dev` que tengas abierto (Control + C en su
   Terminal).
2. Arráncalo escuchando en la red local:
   ```
   npm run dev -- -H 0.0.0.0
   ```
3. Busca la IP de tu Mac en la red Wi-Fi:
   ```
   ipconfig getifaddr en0
   ```
   Te da algo como `192.168.1.23`. Si no sale nada, prueba con
   `ipconfig getifaddr en1`.
4. En el celular (conectado a la **misma** red Wi-Fi), abre Safari o Chrome
   y escribe:
   ```
   http://192.168.1.23:3000
   ```
   (con TU IP del paso 3; es `http`, no `https`).
5. **Al terminar:** en la Terminal, Control + C. Si vas a seguir trabajando
   solo en la Mac, vuelve a arrancar con `npm run dev` (sin `-H 0.0.0.0`).

## Qué revisar en el celular

- **Inicio, catálogo y un producto:** nada se sale hacia los lados (no debe
  haber desplazamiento horizontal); las fotos y los textos se ven completos.
- **Filtros del catálogo:** al tocar "Buscar por nombre" o "Precio",
  **la página no debe hacer zoom** (en iPhone).
- **Carrito:** los botones − y + y "Quitar" se tocan fácil con el dedo.
- **Pago (/checkout):** cada campo abre el teclado correcto:
  - correo: teclado con "@" y sin mayúscula al inicio;
  - teléfono: teclado de números;
  - código postal: teclado numérico;
  - nombre: mayúscula en cada palabra.

  Además, el celular debe ofrecer **autocompletar** tu nombre, correo y
  dirección, y la casilla de términos se marca tocando el texto.
- **Pie de página:** los enlaces (Envíos y devoluciones, Preguntas
  frecuentes, Términos, Privacidad) se tocan fácil.
- **Panel de admin:** inicia sesión y revisa listas y formularios. Las tablas
  se desplazan de lado **dentro** de su recuadro, no toda la página.

## Lo que NO funciona así (y es normal)

- **Pagar hasta el final:** al volver de Mercado Pago, la tienda regresa a
  `NEXT_PUBLIC_SITE_URL` (`http://localhost:3000`), que en el celular no
  existe. Para probar pagos completos usa la guía con túnel
  (`supabase/pruebas/GUIA-PRUEBA-PUBLICA.md`).
- **La primera carga es lenta:** el servidor de desarrollo compila cada
  página la primera vez.

## Por qué funciona (detalle técnico)

- `-H 0.0.0.0` hace que el servidor escuche en la red, no solo en la propia
  Mac.
- `next.config.ts` agrega **solo en desarrollo** las IP privadas de tu Mac a
  `allowedDevOrigins`; sin eso, Next bloquea la recarga en vivo y algunos
  recursos de desarrollo desde otro dispositivo. Si cambias de red (otra IP),
  reinicia `npm run dev -- -H 0.0.0.0` para que tome la IP nueva.
- En producción nada de esto existe: `allowedDevOrigins` no se agrega.
