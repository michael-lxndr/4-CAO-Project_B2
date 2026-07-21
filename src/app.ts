import {
	AssemblerError,
	assemble,
	type DecodedInstruction,
} from "./core/assembler";
import {
	CpuError,
	Rv32iCpu,
	type CpuPhase,
	type CpuSnapshot,
} from "./core/cpu";
import { EXAMPLES, EXAMPLE_LIST, type ExampleProgram } from "./core/examples";

const REGISTER_ABI = [
	"zero",
	"ra",
	"sp",
	"gp",
	"tp",
	"t0",
	"t1",
	"t2",
	"s0",
	"s1",
	"a0",
	"a1",
	"a2",
	"a3",
	"a4",
	"a5",
	"a6",
	"a7",
	"s2",
	"s3",
	"s4",
	"s5",
	"s6",
	"s7",
	"s8",
	"s9",
	"s10",
	"s11",
	"t3",
	"t4",
	"t5",
	"t6",
];

const PHASE_LABEL: Record<CpuPhase, string> = {
	FETCH: "FETCH · Búsqueda",
	DECODE: "DECODE · Decodificación",
	EXECUTE: "EXECUTE · Ejecución",
};

function hex(value: number | null): string {
	return value === null
		? "—"
		: `0x${(value >>> 0).toString(16).padStart(8, "0")}`;
}

function bits(value: number | null, width: number): string {
	return value === null ? "—" : `0b${value.toString(2).padStart(width, "0")}`;
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#039;");
}

function registerLabel(index: number | null): string {
	return index === null ? "—" : `x${index}`;
}

function staticTemplate(): string {
	return `
    <header class="topbar">
      <a class="brand" href="#main-content" aria-label="Ir al simulador">
        <span class="brand-mark" aria-hidden="true">RV</span>
        <span><strong>RV32I Lab</strong><small>Fetch · Decode · Execute</small></span>
      </a>
      <div class="scope-chip"><span aria-hidden="true"></span> Subconjunto educativo · 8 instrucciones</div>
    </header>

    <main id="main-content" class="workspace">
      <section class="hero" aria-labelledby="page-title">
        <div>
          <p class="eyebrow">Arquitectura y Organización de Computadores</p>
          <h1 id="page-title">Mirá cada instrucción <em>por dentro.</em></h1>
          <p>Ensamblá código RV32I real y recorré el ciclo de instrucción fase por fase. Cada valor mostrado proviene del núcleo de simulación.</p>
        </div>
        <div class="legend" aria-label="Leyenda de fases">
          <span><i class="fetch-dot"></i>Fetch</span>
          <span><i class="decode-dot"></i>Decode</span>
          <span><i class="execute-dot"></i>Execute</span>
        </div>
      </section>

      <div class="simulator-grid">
        <aside class="control-column" aria-label="Programa y controles">
          <section class="panel editor-panel">
            <div class="panel-heading">
              <div><span class="step-number">01</span><h2>Programa</h2></div>
              <span class="file-tag">main.s</span>
            </div>
            <label for="example-select">Ejemplo de validación</label>
            <select id="example-select">
              ${EXAMPLE_LIST.map((example) => `<option value="${example.id}">${escapeHtml(example.title)}</option>`).join("")}
            </select>
            <p id="example-description" class="helper-text"></p>
            <label for="assembly-editor">Código ensamblador</label>
            <div class="editor-shell">
              <span class="editor-gutter" aria-hidden="true">1<br>2<br>3<br>4<br>5<br>6<br>7<br>8</span>
              <textarea id="assembly-editor" spellcheck="false" aria-describedby="instruction-help"></textarea>
            </div>
            <p id="instruction-help" class="helper-text">Soporta ADD, SUB, AND, OR, ADDI, LW, SW y BEQ. Comentarios con #.</p>
            <button id="load-button" class="button button-primary" type="button">
              <span aria-hidden="true">↓</span> Cargar programa
            </button>
          </section>

          <section class="panel control-panel">
            <div class="panel-heading">
              <div><span class="step-number">02</span><h2>Control</h2></div>
            </div>
            <div class="button-stack">
              <button id="phase-button" class="button button-phase" type="button" disabled>▶ Siguiente fase</button>
              <button id="instruction-button" class="button button-secondary" type="button" disabled>▷ Siguiente instrucción</button>
              <button id="run-button" class="button button-secondary" type="button" disabled>▶▶ Ejecutar todo</button>
              <button id="reset-button" class="button button-ghost" type="button" disabled>↺ Reiniciar CPU</button>
            </div>
            <div class="shortcut-note"><kbd>Tip</kbd><span>Avanzá por fase para observar los cambios antes de ejecutar todo.</span></div>
          </section>
        </aside>

        <section class="main-column" aria-label="Estado de la CPU">
          <div id="message-area" aria-live="polite" aria-atomic="true"></div>
          <section class="state-strip panel" aria-label="Estado principal">
            <div><span class="metric-label">Fase siguiente</span><strong data-testid="phase" class="phase-badge"></strong></div>
            <div><span class="metric-label">PC</span><strong data-testid="pc" class="mono metric-value"></strong></div>
            <div><span class="metric-label">IR</span><strong data-testid="ir" class="mono metric-value"></strong></div>
            <div><span class="metric-label">Ejecutadas</span><strong data-testid="count" class="mono metric-value"></strong></div>
          </section>

          <section class="panel datapath-panel">
            <div class="panel-heading wide-heading">
              <div><span class="step-number">03</span><h2>Datapath educativo</h2></div>
              <span class="live-label"><i></i> Estado en vivo</span>
            </div>
            <div id="datapath" class="datapath" aria-label="Flujo de datos activo"></div>
            <p id="last-effect" class="effect-note"></p>
          </section>

          <div class="detail-grid">
            <section class="panel decode-panel">
              <div class="panel-heading"><div><span class="step-number">04</span><h2>Campos decodificados</h2></div></div>
              <div id="decoded-fields" class="decoded-fields"></div>
            </section>
            <section class="panel memory-panel">
              <div class="panel-heading"><div><span class="step-number">05</span><h2>Memoria de datos</h2></div><span class="file-tag">no cero</span></div>
              <div id="data-memory" data-testid="data-memory" class="table-scroll"></div>
            </section>
          </div>

          <section class="panel registers-panel">
            <div class="panel-heading wide-heading">
              <div><span class="step-number">06</span><h2>Banco de registros</h2></div>
              <span class="helper-text">Valores decimales con representación hexadecimal</span>
            </div>
            <div id="register-grid" class="register-grid"></div>
          </section>

          <div class="detail-grid bottom-grid">
            <section class="panel instruction-panel">
              <div class="panel-heading"><div><span class="step-number">07</span><h2>Memoria de instrucciones</h2></div></div>
              <div id="instruction-memory" class="table-scroll"></div>
            </section>
            <section class="panel trace-panel">
              <div class="panel-heading"><div><span class="step-number">08</span><h2>Traza de ejecución</h2></div></div>
              <ol id="trace-list" class="trace-list"></ol>
            </section>
          </div>
        </section>
      </div>
    </main>
    <footer><span>RV32I Lab</span><span>Simulación local · Sin datos inventados</span></footer>
  `;
}

function decodedTemplate(decoded: DecodedInstruction | null): string {
	const fields = [
		["Instrucción", decoded?.mnemonic ?? "—", "mnemonic"],
		["Formato", decoded?.format ?? "—", "format"],
		["Opcode", decoded ? bits(decoded.opcode, 7) : "—", "opcode"],
		["rd", decoded ? registerLabel(decoded.rd) : "—", "rd"],
		["rs1", decoded ? registerLabel(decoded.rs1) : "—", "rs1"],
		["rs2", decoded ? registerLabel(decoded.rs2) : "—", "rs2"],
		["funct3", decoded ? bits(decoded.funct3, 3) : "—", "funct3"],
		["funct7", decoded ? bits(decoded.funct7, 7) : "—", "funct7"],
		["Inmediato", decoded?.immediate?.toString() ?? "—", "immediate"],
	];
	return fields
		.map(
			([label, value, key]) => `
    <div class="field-card"><span>${label}</span><strong class="mono" data-field="${key}">${value}</strong></div>
  `,
		)
		.join("");
}

function activeDatapathComponents(snapshot: CpuSnapshot): Set<string> {
	if (snapshot.phase === "FETCH") return new Set(["pc", "imem", "ir"]);
	if (snapshot.phase === "DECODE")
		return new Set(["ir", "control", "registers"]);
	const active = new Set(["control", "registers", "alu"]);
	if (
		snapshot.decoded?.mnemonic === "LW" ||
		snapshot.decoded?.mnemonic === "SW"
	)
		active.add("dmem");
	if (snapshot.decoded?.mnemonic === "BEQ") active.add("pc");
	if (snapshot.decoded?.rd !== null && snapshot.decoded?.rd !== undefined)
		active.add("writeback");
	return active;
}

function datapathTemplate(snapshot: CpuSnapshot): string {
	const active = activeDatapathComponents(snapshot);
	const node = (id: string, eyebrow: string, title: string, value: string) => `
    <div class="datapath-node" data-component="${id}" data-active="${active.has(id)}">
      <span>${eyebrow}</span><strong>${title}</strong><small class="mono">${value}</small>
    </div>`;
	const link = (from: string, to: string) =>
		`<span class="path-link" data-active="${active.has(from) && active.has(to)}" aria-hidden="true">→</span>`;
	return `
    ${node("pc", "Contador", "PC", hex(snapshot.pc))}${link("pc", "imem")}
    ${node("imem", "Lectura", "Mem. instrucciones", snapshot.currentInstructionPc === null ? "PC → instrucción" : hex(snapshot.currentInstructionPc))}${link("imem", "ir")}
    ${node("ir", "Registro", "IR", hex(snapshot.ir))}${link("ir", "control")}
    ${node("control", "Decodifica", "Unidad de control", snapshot.decoded?.mnemonic ?? "opcode")}${link("control", "registers")}
    ${node("registers", "Operandos", "Registros", snapshot.decoded ? `x${snapshot.decoded.rs1}${snapshot.decoded.rs2 === null ? "" : `, x${snapshot.decoded.rs2}`}` : "rs1 · rs2")}${link("registers", "alu")}
    ${node("alu", "Operación", "ALU", snapshot.decoded?.mnemonic ?? "resultado")}${link("alu", "dmem")}
    ${node("dmem", "LW / SW", "Mem. datos", "dirección · dato")}${link("dmem", "writeback")}
    ${node("writeback", "Destino", "Write back", snapshot.decoded?.rd === null || snapshot.decoded?.rd === undefined ? "rd" : `x${snapshot.decoded.rd}`)}
  `;
}

export function bootstrapSimulator(root: HTMLElement): void {
	root.innerHTML = staticTemplate();
	const cpu = new Rv32iCpu();
	let loaded = false;
	let selectedExample: ExampleProgram = EXAMPLES.arithmetic;

	const select = root.querySelector<HTMLSelectElement>("#example-select")!;
	const editor = root.querySelector<HTMLTextAreaElement>("#assembly-editor")!;
	const description = root.querySelector<HTMLElement>("#example-description")!;
	const messageArea = root.querySelector<HTMLElement>("#message-area")!;
	const controls = [
		root.querySelector<HTMLButtonElement>("#phase-button")!,
		root.querySelector<HTMLButtonElement>("#instruction-button")!,
		root.querySelector<HTMLButtonElement>("#run-button")!,
		root.querySelector<HTMLButtonElement>("#reset-button")!,
	];

	const selectExample = (example: ExampleProgram): void => {
		selectedExample = example;
		editor.value = example.source;
		description.textContent = example.description;
		showStatus(`Ejemplo “${example.title}” listo para ensamblar.`);
	};

	const showStatus = (message: string): void => {
		messageArea.innerHTML = `<div class="message message-status" role="status">${escapeHtml(message)}</div>`;
	};

	const showError = (error: unknown): void => {
		const message = error instanceof Error ? error.message : String(error);
		messageArea.innerHTML = `<div class="message message-error" role="alert"><strong>Error:</strong> ${escapeHtml(message)}</div>`;
	};

	const setControlState = (snapshot: CpuSnapshot): void => {
		controls.forEach((button) => {
			button.disabled = !loaded || snapshot.halted;
		});
		root.querySelector<HTMLButtonElement>("#reset-button")!.disabled =
			!loaded;
	};

	const render = (): void => {
		const snapshot = cpu.snapshot();
		root.querySelector<HTMLElement>('[data-testid="phase"]')!.textContent =
			snapshot.halted ? "HALT · Finalizado" : PHASE_LABEL[snapshot.phase];
		root.querySelector<HTMLElement>('[data-testid="phase"]')!.dataset.phase =
			snapshot.halted ? "HALT" : snapshot.phase;
		root.querySelector<HTMLElement>('[data-testid="pc"]')!.textContent = hex(
			snapshot.pc,
		);
		root.querySelector<HTMLElement>('[data-testid="ir"]')!.textContent = hex(
			snapshot.ir,
		);
		root.querySelector<HTMLElement>('[data-testid="count"]')!.textContent =
			snapshot.instructionCount.toString();
		root.querySelector<HTMLElement>("#last-effect")!.textContent =
			snapshot.lastEffect;
		root.querySelector<HTMLElement>("#datapath")!.innerHTML =
			datapathTemplate(snapshot);
		root.querySelector<HTMLElement>("#decoded-fields")!.innerHTML =
			decodedTemplate(snapshot.decoded);

		root.querySelector<HTMLElement>("#register-grid")!.innerHTML =
			snapshot.registers
				.map(
					(value, index) => `
      <div class="register-card ${index === 0 ? "zero-register" : ""}" data-register="x${index}">
        <span><strong>x${index}</strong><small>${REGISTER_ABI[index]}</small></span>
        <span><strong data-value>${value}</strong><small class="mono">${hex(value)}</small></span>
      </div>
    `,
				)
				.join("");

		root.querySelector<HTMLElement>("#data-memory")!.innerHTML =
			snapshot.dataMemory.length > 0
				? `<table><thead><tr><th>Dirección</th><th>Valor decimal</th><th>Hexadecimal</th></tr></thead><tbody>${snapshot.dataMemory.map(({ address, value }) => `<tr><td class="mono">${hex(address)}</td><td>${value}</td><td class="mono">${hex(value)}</td></tr>`).join("")}</tbody></table>`
				: '<div class="empty-state"><span aria-hidden="true">◇</span><p>Sin palabras distintas de cero</p><small>SW mostrará aquí sus cambios.</small></div>';

		const highlightedPc =
			snapshot.phase === "FETCH"
				? snapshot.pc
				: snapshot.currentInstructionPc;
		root.querySelector<HTMLElement>("#instruction-memory")!.innerHTML =
			snapshot.instructionMemory.length > 0
				? `<table><thead><tr><th>PC</th><th>Máquina</th><th>Ensamblador</th></tr></thead><tbody>${snapshot.instructionMemory
						.map(
							(instruction) => `
          <tr data-testid="instruction-row" data-current="${instruction.pc === highlightedPc}">
            <td class="mono">${hex(instruction.pc)}</td><td class="mono">${hex(instruction.word)}</td><td class="mono source-cell">${escapeHtml(instruction.source)}</td>
          </tr>`,
						)
						.join("")}</tbody></table>`
				: '<div class="empty-state compact"><p>Cargá un programa para llenar esta memoria.</p></div>';

		root.querySelector<HTMLElement>("#trace-list")!.innerHTML =
			snapshot.trace.length > 0
				? [...snapshot.trace]
						.reverse()
						.map((entry) => `<li>${escapeHtml(entry)}</li>`)
						.join("")
				: '<li class="trace-empty">La traza aparecerá al ejecutar una fase.</li>';
		setControlState(snapshot);
	};

	const perform = (
		action: () => void,
		success: (snapshot: CpuSnapshot) => string,
	): void => {
		try {
			action();
			render();
			showStatus(success(cpu.snapshot()));
		} catch (error) {
			render();
			showError(error);
		}
	};

	select.addEventListener("change", () =>
		selectExample(EXAMPLES[select.value as ExampleProgram["id"]]),
	);
	root
		.querySelector<HTMLButtonElement>("#load-button")!
		.addEventListener("click", () => {
			try {
				const program = assemble(editor.value);
				cpu.loadProgram(program);
				loaded = true;
				render();
				showStatus(
					`Programa cargado: ${program.words.length} instrucciones (${program.words.length * 4} bytes).`,
				);
			} catch (error) {
				if (!loaded) render();
				showError(
					error instanceof AssemblerError
						? error
						: new AssemblerError(String(error)),
				);
			}
		});
	root
		.querySelector<HTMLButtonElement>("#phase-button")!
		.addEventListener("click", () =>
			perform(
				() => cpu.stepPhase(),
				(snapshot) =>
					snapshot.halted
						? `Programa finalizado: ${snapshot.instructionCount} instrucciones ejecutadas.`
						: `Fase completada. Sigue ${PHASE_LABEL[snapshot.phase]}.`,
			),
		);
	root
		.querySelector<HTMLButtonElement>("#instruction-button")!
		.addEventListener("click", () =>
			perform(
				() => cpu.nextInstruction(),
				(snapshot) =>
					snapshot.halted
						? `Programa finalizado: ${snapshot.instructionCount} instrucciones ejecutadas.`
						: `Instrucción completada. Total: ${snapshot.instructionCount}.`,
			),
		);
	root
		.querySelector<HTMLButtonElement>("#run-button")!
		.addEventListener("click", () =>
			perform(
				() => cpu.run(),
				(snapshot) =>
					`Ejecución finalizada: ${snapshot.instructionCount} instrucciones ejecutadas.`,
			),
		);
	root
		.querySelector<HTMLButtonElement>("#reset-button")!
		.addEventListener("click", () =>
			perform(
				() => cpu.reset(),
				() => "CPU reiniciada; el programa continúa cargado.",
			),
		);

	selectExample(selectedExample);
	render();
}

export { CpuError };
