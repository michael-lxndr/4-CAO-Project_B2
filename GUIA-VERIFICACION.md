# Guía de verificación y entendimiento — RV32I Lab

> Para Michael. Escrita para que entiendas **qué hizo tu compañero**, **cómo comprobar vos mismo que funciona**, y **qué te falta para cerrar el informe**.
> Fecha de verificación: 2026-07-21.

---

## 0. Veredicto rápido (lo primero que querés saber)

**El proyecto está bien hecho y cumple los objetivos del informe.** No es humo de IA sin sentido: es un simulador RV32I real, correcto y probado.

Evidencia que corrí yo mismo, hoy, en tu máquina:

| Comprobación | Comando | Resultado |
|---|---|---|
| Pruebas automatizadas | `npm run test:run` | **29/29 pasan** (4 archivos de test) |
| Verificación reproducible | `npm run verify` | **3/3 programas, precisión 100 %** |
| Compilación TypeScript | `tsc` (dentro de `npm run build`) | **Sin errores** (compila limpio) |

Traducción: los tres programas de prueba del informe (aritmética, memoria y salto) producen **exactamente** el estado final esperado, y además coincide el PC final, la cantidad de instrucciones y la secuencia exacta de direcciones ejecutadas. Eso es lo que el informe llama *"precisión de ejecución"* — y da **100 %**.

Lo único que falta es **trabajo tuyo de informe**, no de código: la sección 4 (Resultados) en adelante es la plantilla MDPI de ejemplo y hay que rellenarla con capturas y tablas. Eso lo vemos en la sección 6 de esta guía.

---

## 1. Qué es este proyecto, en una frase

Es una **página web** que simula el ciclo **Fetch–Decode–Execute** de un procesador RISC-V, para el subconjunto **RV32I**. Vos escribís código ensamblador, la app lo convierte a instrucciones binarias reales de 32 bits, y podés avanzar **fase por fase** viendo cómo cambian el PC, el IR, los registros, la memoria y el datapath.

Está hecho con **TypeScript + Vite** (no "Bit"; Vite es el empaquetador/servidor de desarrollo). No usa ningún framework raro: es TypeScript puro dividido en módulos, y una interfaz en HTML/CSS generada desde el código.

**Subconjunto implementado (8 instrucciones):**

| Formato | Instrucciones | Para qué sirven |
|---|---|---|
| R | `ADD`, `SUB`, `AND`, `OR` | operan entre dos registros |
| I | `ADDI`, `LW` | operan con un valor inmediato / cargan de memoria |
| S | `SW` | guardan en memoria |
| B | `BEQ` | salto condicional (si dos registros son iguales) |

Esto cubre justo lo que pide el objetivo 3 del informe: "tipo R, I y algunas de tipo S/B".

---

## 2. El mapa del proyecto — qué es cada sección

El programa está "dividido en muchas secciones" como decías. Acá está qué hace cada una, ordenadas de la más importante a la menos. La regla de oro: **toda la lógica del procesador vive en `src/core/`**. Lo demás es interfaz, pruebas y evidencia.

```
src/core/assembler.ts      ← el "traductor": texto → binario y binario → campos
src/core/cpu.ts            ← el procesador: el ciclo Fetch-Decode-Execute
src/core/examples.ts       ← los 3 programas de prueba con sus resultados esperados
src/core/verification.ts   ← el "juez": corre los ejemplos y dice si pasan
src/app.ts                 ← la interfaz visual y los botones
src/main.ts                ← arranque (conecta app.ts con la página)
index.html                 ← el esqueleto HTML de la página
src/styles.css             ← el diseño visual
scripts/verify.ts          ← genera la evidencia reproducible (el JSON)
verification/              ← donde queda guardada esa evidencia
*.test.ts                  ← las pruebas automatizadas (una por módulo)
```

### 2.1 `assembler.ts` — el traductor (ensamblador + decodificador)

Hace dos trabajos opuestos:

- **Ensamblar** (`assemble`): toma tu texto (`ADD x3, x1, x2`) y lo convierte en una **palabra máquina de 32 bits** real, siguiendo la codificación oficial de RISC-V (opcode, funct3, funct7, campos de registro, inmediatos). Valida cada línea y, si algo está mal, tira un error **con número de línea**.
- **Decodificar** (`decodeWord`): toma esa palabra de 32 bits y la vuelve a separar en sus campos (`opcode`, `rd`, `rs1`, `rs2`, `funct3`, `funct7`, inmediato).

**Por qué esto importa (y por qué está bien hecho):** el simulador **no hace trampa**. No mira el texto "ADD" y dice "ah, sumá". Convierte a binario y después **decodifica el binario**, igual que un procesador real. Eso es exactamente lo que pide el objetivo: "decodificación de palabras máquina reales, no interpretación directa del texto". Los inmediatos de los formatos I/S/B se reconstruyen bit por bit y se les aplica **extensión de signo** (para que un -1 siga siendo -1 en 32 bits).

### 2.2 `cpu.ts` — el procesador (el corazón)

Es la clase `Rv32iCpu`. Modela el estado interno de una CPU:

- **banco de 32 registros** (`Int32Array` de 32 posiciones — aritmética de 32 bits real);
- **memoria de datos** (para `LW`/`SW`);
- **PC** (program counter), **IR** (registro de instrucción), y la fase actual.

Y expone el ciclo en tres fases separadas, que es **el objetivo central del informe**:

- `fetch()` — lee `MemInstr[PC]` al IR, guarda el PC de esa instrucción, e incrementa PC en 4.
- `decode()` — usa `decodeWord` para interpretar el IR y saber qué operación es.
- `execute()` — la ALU calcula, y según la instrucción se escribe un registro, la memoria, o se cambia el PC (salto).

Detalles correctos que vale la pena que sepas para exponer:

- **`x0` siempre vale 0.** Aunque intentes escribirlo, se ignora (línea que fuerza `registers[0] = 0`). Es una regla real de RISC-V.
- **`LW`/`SW` exigen dirección alineada a 4** y dentro del rango 0–4092; si no, error.
- **`BEQ` calcula el destino desde el PC de la propia instrucción**, no desde el siguiente. Eso es lo correcto en RISC-V.
- **HALT**: la CPU se detiene cuando el PC llega justo al final del programa.
- Botones `stepPhase` (una fase), `nextInstruction` (una instrucción completa), `run` (todo, con límite de seguridad anti-bucle-infinito), `reset`.

### 2.3 `examples.ts` — los tres programas de prueba

Son los mismos tres casos del informe, cada uno con su **resultado esperado escrito a mano** (registros, memoria, PC final, cantidad de instrucciones y secuencia de PCs). Esto es la "traza de referencia calculada manualmente" que menciona el método 3.3 del informe.

### 2.4 `verification.ts` — el juez

Corre cada ejemplo en el núcleo **de producción** (el mismo `cpu.ts` que usa la web, no una copia falsa) y compara el resultado real contra el esperado, campo por campo. Calcula el `accuracyPercent`. Esto es lo que produce el **100 % de precisión**.

### 2.5 `app.ts` — la interfaz visual

Genera toda la pantalla y conecta los botones. Muestra, en vivo y en cada fase:

- estado principal: **fase siguiente, PC, IR, instrucciones ejecutadas**;
- **datapath educativo**: los bloques (PC → Mem. instrucciones → IR → Unidad de control → Registros → ALU → Mem. datos → Write back) que se **iluminan en verde** según la fase activa;
- **campos decodificados** (opcode en binario, rd, rs1, rs2, funct3, funct7, inmediato);
- **banco de 32 registros** (decimal + hexadecimal, con nombres ABI como `ra`, `sp`, `t0`…);
- **memoria de datos**, **memoria de instrucciones** (con la fila actual resaltada) y **traza de ejecución**.

Esto cubre el objetivo 4: "interfaz visual que represente en tiempo real registros, memoria, PC e IR en cada ciclo".

### 2.6 Archivos de apoyo

- `main.ts` / `index.html` / `styles.css`: arranque, esqueleto y diseño.
- `scripts/verify.ts`: script que imprime el reporte y lo guarda en `verification/latest-results.json` (evidencia reproducible).
- `*.test.ts`: 29 pruebas automáticas que cubren ensamblado, decodificación, extensión de signo, las tres fases, ALU, memoria, saltos tomados/no tomados, `x0`, reinicio, errores y los controles de la interfaz.

---

## 3. Cómo verificás vos mismo que funciona (doble verificación)

Abrí PowerShell en la carpeta del proyecto y corré esto **en orden**. Al lado te digo qué tenés que ver para dar por bueno cada paso.

```powershell
cd "C:\Workspace\U\4\CA&O\2\cpu-rv32i-simulator"
npm install
```

**(1) Pruebas automatizadas**
```powershell
npm run test:run
```
✅ Tenés que ver: `Test Files 4 passed (4)` y `Tests 29 passed (29)`. Si aparece algún `failed`, algo se rompió.

**(2) Verificación reproducible (la precisión del informe)**
```powershell
npm run verify
```
✅ Tenés que ver al final: `SUMMARY {"programs":3,"passed":3,"failed":0,"accuracyPercent":100}`.
Y se regenera el archivo `verification/latest-results.json` con el detalle. **Esa es tu tabla de precisión para el informe.**

**(3) La interfaz visual (para las capturas)**
```powershell
npm run dev
```
✅ Abrí en el navegador la URL que imprime Vite (normalmente `http://localhost:5173/`). Deberías ver el "RV32I Lab". Ahí:
1. Elegí un ejemplo en el desplegable (empezá por "Aritmética").
2. Tocá **Cargar programa**.
3. Tocá **Siguiente fase** varias veces y mirá cómo cambian PC, IR, los campos decodificados y los bloques verdes del datapath.
4. Tocá **Ejecutar todo** para ver el estado final.

Para verificar a mano que la aritmética está bien: al terminar el ejemplo "Aritmética" tenés que ver `x1=5`, `x2=3`, `x3=8` (la suma), `x4=2` (la resta), PC final `0x00000010` (16) y **4** instrucciones ejecutadas.

---

## 4. Cómo cada objetivo del informe queda cubierto

Esta tabla es oro para tu exposición: **objetivo del informe → dónde está en el proyecto → cómo se prueba.**

| # | Objetivo (sección 0 del informe) | Dónde vive | Evidencia |
|---|---|---|---|
| 1 | Simulador visual e interactivo del ciclo F-D-E, subconjunto RV32I | `app.ts` + `cpu.ts` | Correr `npm run dev` y avanzar por fases |
| 2 | Modelar estructura interna (registros, mem. instr./datos, unidad de control, ALU, buses) | `cpu.ts` (estado) + datapath en `app.ts` | El datapath muestra cada componente |
| 3 | Implementar las 3 fases para instrucciones R, I y S/B | `cpu.ts` (`fetch`/`decode`/`execute`), `assembler.ts` | 8 instrucciones en 4 formatos; tests de cada fase |
| 4 | Interfaz que muestre registros, memoria, PC e IR en cada ciclo | `app.ts` (`render`) | Visible en la web, actualiza cada fase |
| 5 | Validar con programas de prueba vs traza esperada | `examples.ts` + `verification.ts` | `npm run verify` → 3/3 |
| 6 | Medir precisión de ejecución (% correcto) | `verification.ts` (`accuracyPercent`) | **100 %** en `latest-results.json` |

**Sobre el objetivo 6 (medición):** el informe también menciona "claridad de la visualización mediante pruebas con usuarios" y "tiempo de respuesta". Eso **no es código**: es una prueba de usabilidad que tenés que hacer vos (mostrarle la app a un par de compañeros y anotar si entendieron). Lo aclaro en la sección 6 para que no te agarre desprevenido en la exposición.

---

## 5. Lo único que encontré para tener en cuenta (honestidad total)

No te voy a decir que está todo perfecto sin mirar. Lo que vi:

- **El código es correcto y está probado.** No encontré errores de lógica en el núcleo. La codificación/decodificación RV32I sigue la especificación.
- **Alcance limitado a propósito:** son 8 instrucciones. Eso **está bien** — el informe pide "un subconjunto representativo", no todo RV32I. No lo presentes como "el procesador completo"; presentalo como "un subconjunto educativo representativo", que es lo que es.
- **Las mediciones no técnicas faltan** (usabilidad con usuarios, tiempo de respuesta). Eso lo tenés que generar vos porque depende de personas reales, no del programa.

Nada de esto te bloquea la entrega. Es lo que tenés que **saber decir** si te preguntan.

---

## 6. Tu tarea — checklist para cerrar el informe hoy

Yo verifiqué el motor. Ahora te toca a vos la parte de informe. En orden:

- [ ] **1. Corré los 3 comandos** de la sección 3 y confirmá que ves lo mismo que digo (doble verificación).
- [ ] **2. Sacá las capturas** para la sección 4 (Resultados). Las mínimas:
  1. La interfaz completa con el ejemplo "Aritmética" cargado.
  2. El estado **DECODE** de `ADD x3, x1, x2` (se ven los campos decodificados y el IR).
  3. El estado **EXECUTE** de esa misma instrucción (ALU y registros en verde).
  4. Resultado final de "Memoria": `Mem[0x00000010] = 42` y `x3 = 42`.
  5. Resultado final de "Salto": la traza saltando a `0x00000010`, `x3 = 7`, 4 instrucciones (y el PC 12 omitido).
  6. La terminal con `npm run test:run` y `npm run verify` en verde.
- [ ] **3. Armá la tabla de precisión** en la sección 4 copiando los datos de `verification/latest-results.json` (los 3 programas, precisión 100 %).
- [ ] **4. Escribí 2–3 párrafos** interpretando esos resultados (para eso te sirve la sección 4 de esta guía: qué se probó y qué demostró).
- [ ] **5. (Opcional pero suma) Prueba de usabilidad:** mostrale la app a 2–3 compañeros, preguntales si entendieron el ciclo, y anotá una frase de cada uno. Eso cubre el objetivo 6 completo.

Cuando tengas las capturas, la tabla y los párrafos, el informe está listo para enviar.

---

## 6.bis Guion de capturas — verificado en vivo por mí

Manejé la app en el navegador real y confirmé cada estado. Seguí esta secuencia de clics y, cuando la pantalla muestre **exactamente** los valores que anoto, apretá `Impr Pant` (PrintScreen) o `Win + Shift + S` para recortar. Así sabés que capturaste el fotograma correcto.

> Antes de empezar: `npm run dev` corriendo y la página abierta. Los botones son: **Cargar programa**, **Siguiente fase**, **Siguiente instrucción**, **Ejecutar todo**, **Reiniciar CPU**.

**Captura 1 — Interfaz completa (aritmética cargada)**
1. Desplegable → "Aritmética: ADD y SUB". Clic **Cargar programa**.
2. Capturá la pantalla completa. Debe verse la memoria de instrucciones con:
   `0x00000000 0x00500093 ADDI x1, x0, 5` … `0x0000000c 0x40208233 SUB x4, x1, x2`.

**Captura 2 — DECODE de `ADD x3, x1, x2`** *(estado clave del informe)*
1. Con aritmética cargada: **Siguiente instrucción** ×2, después **Siguiente fase** ×2.
2. Confirmá que "Fase siguiente" diga **EXECUTE** y que "Campos decodificados" muestre:
   `INSTRUCCIÓN ADD · FORMATO R · OPCODE 0b0110011 · RD x3 · RS1 x1 · RS2 x2 · FUNCT3 0b000 · FUNCT7 0b0000000`.
   En el datapath se iluminan Unidad de control (ADD), Registros (x1, x2), ALU (ADD) y Write back (x3). Capturá.

**Captura 3 — EXECUTE de `ADD` (resultado en la ALU)**
1. Una vez en el estado anterior: **Siguiente fase** ×1.
2. El registro `x3` pasa a **8 (0x00000008)** y la nota dice `ALU: suma; x3 ← 8`. Capturá con la ALU y el banco de registros activos.

**Captura 4 — Memoria (SW + LW), estado final**
1. Desplegable → "Memoria: SW y LW". Clic **Cargar programa**, después **Ejecutar todo**.
2. Confirmá: **Memoria de datos** muestra `0x00000010 · 42 · 0x0000002a`, y en registros `x3 = 42`. PC final `0x00000010`, 4 ejecutadas. Capturá.

**Captura 5 — Salto (BEQ tomado), estado final**
1. Desplegable → "Salto: BEQ tomado". Clic **Cargar programa**, después **Ejecutar todo**.
2. Confirmá: `x1=5, x2=5, x3=7`, PC final **0x00000014 (20)**, 4 ejecutadas, "HALT · Finalizado".
3. En la **traza** buscá el salto: `EXECUTE BEQ: Comparación 5 = 5; salto tomado: PC ← 0x00000010` y que **no aparezca** ningún `FETCH @ 0x0000000c` (el PC 12 quedó omitido). Capturá mostrando la traza.

**Captura 6 — Terminal con las pruebas en verde**
En PowerShell, una tras otra:
```powershell
npm run test:run
npm run verify
```
Capturá la terminal mostrando `Tests 29 passed (29)` y `accuracyPercent":100`.

> **Todos estos valores los verifiqué yo hoy en tu máquina.** Si al capturar ves algo distinto, avisame — significaría que algo cambió y lo revisamos.

---

## 7. Si algo falla cuando lo corras

- **`npm install` da error** → confirmá que tenés Node 22+ (`node --version`).
- **`npm run dev` no abre nada** → mirá qué URL imprime Vite en la terminal y abrila a mano.
- **Un test falla** → copiame el mensaje de error y lo miramos; no toques el código todavía.
- **El `&` de la ruta rompe algo** → por eso los scripts llaman a Node con la ruta completa; no cambies eso.

Cualquier duda puntual, preguntame y lo resolvemos. Pero con esto ya podés verificar, capturar y cerrar.
