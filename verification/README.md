# Evidencia de verificación

Ejecutá `npm run verify` desde la raíz del proyecto. El comando usa el mismo ensamblador y la misma CPU que la interfaz, imprime los resultados reales y vuelve a generar `latest-results.json`.

El archivo JSON contiene:

- registros relevantes de cada programa;
- palabras no nulas de la memoria de datos;
- PC final y cantidad real de instrucciones ejecutadas;
- direcciones de las instrucciones realmente buscadas;
- cada comprobación y su estado aprobado/reprobado;
- resumen combinado y porcentaje de precisión.

El PC final, la cantidad de instrucciones y la secuencia exacta de PCs ejecutados son comprobaciones obligatorias que participan en `passed`; no son datos meramente informativos.

No edites `latest-results.json` a mano: la evidencia debe regenerarse con el comando.
