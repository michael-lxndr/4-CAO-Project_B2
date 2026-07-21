# RV32I Lab — simulador Fetch–Decode–Execute

Aplicación web educativa que ensambla y ejecuta un subconjunto real de RV32I. Visualiza PC, IR, campos decodificados, banco de 32 registros, memorias, datapath y traza en tres fases separadas.

## Alcance implementado

| Formato | Instrucciones |
|---|---|
| R | `ADD`, `SUB`, `AND`, `OR` |
| I | `ADDI`, `LW` |
| S | `SW` |
| B | `BEQ` |

Características del núcleo:

- palabras e instrucciones de 32 bits;
- PC direccionado por bytes e instrucciones separadas por 4 bytes;
- decodificación de palabras máquina reales, no interpretación directa del texto;
- inmediatos I/S/B reconstruidos y extendidos con signo;
- aritmética con desbordamiento de 32 bits;
- `x0` siempre conserva el valor cero;
- `LW` y `SW` exigen dirección alineada a 4 bytes, dentro de 0–4092;
- `BEQ` calcula el destino desde el PC de la propia instrucción;
- errores con número de línea para código ensamblador inválido.

## Requisitos

- Node.js 22 o posterior.
- npm 11 o posterior.

## Instalación y ejecución

Abrí PowerShell en esta carpeta:

```powershell
cd "C:\Workspace\U\4\CA&O\2\cpu-rv32i-simulator"
npm install
npm run dev
```

Abrí la URL que imprime Vite, normalmente <http://localhost:5173/>.

> Los scripts invocan Node de forma explícita porque el carácter `&` de la ruta del curso puede romper la resolución de binarios de npm en Windows si se usa un script como `vite` sin ruta.

## Cómo funciona

1. **Ensamblado:** `Cargar programa` valida cada línea y genera una palabra máquina RV32I de 32 bits.
2. **Fetch:** lee `MemInstr[PC]` en el IR, conserva el PC de la instrucción e incrementa el PC en 4.
3. **Decode:** extrae `opcode`, `rd`, `rs1`, `rs2`, `funct3`, `funct7` e inmediato según R/I/S/B.
4. **Execute:** la ALU calcula el resultado; luego se actualiza un registro, memoria o PC según la instrucción.
5. **Finalización:** la CPU entra en HALT cuando el PC alcanza exactamente el final del programa.

La insignia superior indica la **siguiente fase que se ejecutará**. Los componentes verdes del datapath son los que intervienen en esa fase. La traza registra lo que ya ocurrió.

### Controles

- **Cargar programa:** ensambla el editor y reinicia el estado con ese programa.
- **Siguiente fase:** completa una sola fase Fetch, Decode o Execute.
- **Siguiente instrucción:** completa exactamente una instrucción desde la fase actual.
- **Ejecutar todo:** ejecuta hasta HALT (con límite de seguridad).
- **Reiniciar CPU:** limpia registros, memoria, PC, IR y traza, pero conserva el programa cargado.

## Pruebas automatizadas

```powershell
npm run test:run
```

Modo interactivo durante desarrollo:

```powershell
npm test
```

Las pruebas cubren ensamblado/codificación, decodificación, extensión de signo, las tres fases, ALU, memoria, ramas tomadas y no tomadas, x0, reinicio, errores y controles de interfaz.

## Verificación reproducible de los tres programas

```powershell
npm run verify
```

El comando ejecuta **el núcleo de producción**, imprime un objeto JSON por programa y escribe `verification/latest-results.json`. El estado aprobado exige que coincidan no solo registros y memoria, sino también el PC final, la cantidad de instrucciones y la secuencia exacta de PCs ejecutados; cualquiera de esas diferencias reprueba el programa y reduce el resumen combinado.

### A. Aritmética

```asm
ADDI x1, x0, 5
ADDI x2, x0, 3
ADD x3, x1, x2
SUB x4, x1, x2
```

Comprobar: `x1=5`, `x2=3`, `x3=8`, `x4=2`, PC final `16`, 4 instrucciones ejecutadas.

### B. Memoria

```asm
ADDI x1, x0, 16
ADDI x2, x0, 42
SW x2, 0(x1)
LW x3, 0(x1)
```

Comprobar: `Mem[16]=42`, `x3=42`, PC final `16`, 4 instrucciones ejecutadas.

### C. Rama

```asm
ADDI x1, x0, 5
ADDI x2, x0, 5
BEQ x1, x2, 8
ADDI x3, x0, 99
ADDI x3, x0, 7
```

Comprobar: direcciones ejecutadas `[0,4,8,16]`, PC `12` omitido, `x3=7`, PC final `20`, 4 instrucciones ejecutadas.

## Compilación de entrega

```powershell
npm run build
```

El sitio estático queda en `dist/`. Para revisar esa compilación localmente:

```powershell
npm run dev -- --host 127.0.0.1
```

## Capturas recomendadas para el informe

1. Interfaz completa con el ejemplo aritmético cargado.
2. Estado DECODE de `ADD x3, x1, x2`, mostrando IR y campos.
3. Estado EXECUTE de la misma instrucción, con ALU y banco de registros activos.
4. Resultado final del ejemplo de memoria: `0x00000010 = 42` y `x3 = 42`.
5. Resultado final de la rama: traza con salto a `0x00000010`, `x3 = 7` y 4 instrucciones.
6. Terminal con `npm run test:run` y `npm run verify` aprobados.

No inventes métricas ni edites resultados: regenerá la evidencia cada vez que cambie el código.

## Estructura principal

```text
src/core/assembler.ts      ensamblador y decodificador RV32I
src/core/cpu.ts            CPU y máquina de estados trifásica
src/core/examples.ts       programas de validación
src/core/verification.ts   verificación reutilizable
src/app.ts                 interfaz y eventos
src/styles.css             diseño responsive y accesible
scripts/verify.ts          salida reproducible para evidencia
verification/              resultados de validación
```
