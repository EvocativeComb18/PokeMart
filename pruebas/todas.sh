#!/bin/sh
# Corre TODAS las pruebas locales (datos falsos, sin red ni base).
# Uso: sh pruebas/todas.sh   (desde la raíz del repositorio)
fallas=0
for f in $(find pruebas -name 'prueba-*.ts' | sort); do
  salida=$(node pruebas/correr.cjs "$f" 2>/dev/null)
  ok=$(printf '%s\n' "$salida" | grep -c '^OK')
  final=$(printf '%s\n' "$salida" | tail -1)
  printf '%-45s %3s OK  %s\n' "$f" "$ok" "$final"
  [ "$final" = "TODAS OK" ] || fallas=$((fallas + 1))
done
echo "Archivos con fallas: $fallas"
[ "$fallas" -eq 0 ]
