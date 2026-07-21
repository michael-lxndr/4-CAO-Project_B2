// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { bootstrapSimulator } from "./app";

function button(label: string): HTMLButtonElement {
	const element = [
		...document.querySelectorAll<HTMLButtonElement>("button"),
	].find((candidate) => candidate.textContent?.trim().endsWith(label));
	if (!element) throw new Error(`No se encontró el botón ${label}`);
	return element;
}

describe("simulator interface", () => {
	beforeEach(() => {
		document.body.innerHTML = '<div id="app"></div>';
		bootstrapSimulator(document.querySelector<HTMLDivElement>("#app")!);
	});

	it("loads the selected example and presents actual instruction memory", () => {
		button("Cargar programa").click();

		expect(
			document.querySelector('[data-testid="phase"]')?.textContent,
		).toContain("FETCH");
		expect(document.querySelector('[data-testid="pc"]')?.textContent).toBe(
			"0x00000000",
		);
		expect(
			document.querySelectorAll('[data-testid="instruction-row"]'),
		).toHaveLength(4);
		expect(document.querySelector('[role="status"]')?.textContent).toContain(
			"4 instrucciones",
		);
	});

	it("steps visibly through Fetch and Decode using real machine words", () => {
		button("Cargar programa").click();
		button("Siguiente fase").click();

		expect(
			document.querySelector('[data-testid="phase"]')?.textContent,
		).toContain("DECODE");
		expect(document.querySelector('[data-testid="pc"]')?.textContent).toBe(
			"0x00000004",
		);
		expect(document.querySelector('[data-testid="ir"]')?.textContent).toBe(
			"0x00500093",
		);

		button("Siguiente fase").click();
		expect(
			document.querySelector('[data-testid="phase"]')?.textContent,
		).toContain("EXECUTE");
		expect(
			document.querySelector('[data-field="mnemonic"]')?.textContent,
		).toBe("ADDI");
		expect(
			document.querySelector('[data-field="immediate"]')?.textContent,
		).toBe("5");
	});

	it("runs the memory example and shows register and memory results", () => {
		const select =
			document.querySelector<HTMLSelectElement>("#example-select")!;
		select.value = "memory";
		select.dispatchEvent(new Event("change"));
		button("Cargar programa").click();
		button("Ejecutar todo").click();

		expect(
			document.querySelector('[data-register="x3"] [data-value]')
				?.textContent,
		).toBe("42");
		expect(
			document.querySelector('[data-testid="data-memory"]')?.textContent,
		).toContain("0x00000010");
		expect(
			document.querySelector('[data-testid="data-memory"]')?.textContent,
		).toContain("42");
		expect(document.querySelector('[role="status"]')?.textContent).toContain(
			"4 instrucciones ejecutadas",
		);
	});

	it("reports assembler errors without replacing the last valid CPU state", () => {
		const editor =
			document.querySelector<HTMLTextAreaElement>("#assembly-editor")!;
		editor.value = "MUL x1, x2, x3";
		button("Cargar programa").click();

		const alert = document.querySelector('[role="alert"]');
		expect(alert?.textContent).toContain("Instrucción no soportada: MUL");
		expect(
			document.querySelectorAll('[data-testid="instruction-row"]'),
		).toHaveLength(0);
	});

	it("resets register and memory changes while preserving the loaded program", () => {
		button("Cargar programa").click();
		button("Ejecutar todo").click();
		expect(
			document.querySelector('[data-register="x3"] [data-value]')
				?.textContent,
		).toBe("8");

		button("Reiniciar CPU").click();
		expect(
			document.querySelector('[data-register="x3"] [data-value]')
				?.textContent,
		).toBe("0");
		expect(
			document.querySelectorAll('[data-testid="instruction-row"]'),
		).toHaveLength(4);
		expect(
			document.querySelector('[data-testid="phase"]')?.textContent,
		).toContain("FETCH");
	});

	it("completes one instruction and then proves the branch example skipped PC 12", () => {
		button("Cargar programa").click();
		button("Siguiente instrucción").click();
		expect(
			document.querySelector('[data-register="x1"] [data-value]')
				?.textContent,
		).toBe("5");
		expect(document.querySelector('[data-testid="count"]')?.textContent).toBe(
			"1",
		);

		const select =
			document.querySelector<HTMLSelectElement>("#example-select")!;
		select.value = "branch";
		select.dispatchEvent(new Event("change"));
		button("Cargar programa").click();
		button("Ejecutar todo").click();

		expect(
			document.querySelector('[data-register="x3"] [data-value]')
				?.textContent,
		).toBe("7");
		expect(document.querySelector('[data-testid="count"]')?.textContent).toBe(
			"4",
		);
		expect(document.querySelector("#trace-list")?.textContent).toContain(
			"salto tomado: PC ← 0x00000010",
		);
		expect(document.querySelector("#trace-list")?.textContent).not.toContain(
			"FETCH @ 0x0000000c",
		);
	});
});
