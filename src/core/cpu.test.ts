import { describe, expect, it } from "vitest";
import { assemble } from "./assembler";
import { CpuError, Rv32iCpu } from "./cpu";

function cpuFor(source: string): Rv32iCpu {
	const cpu = new Rv32iCpu();
	cpu.loadProgram(assemble(source));
	return cpu;
}

describe("RV32I three-phase CPU", () => {
	it("loads a program and exposes a clean Fetch state", () => {
		const cpu = cpuFor("ADDI x1, x0, 5\nADD x2, x1, x1");

		expect(cpu.snapshot()).toMatchObject({
			phase: "FETCH",
			pc: 0,
			ir: null,
			halted: false,
			instructionCount: 0,
		});
		expect(cpu.snapshot().instructionMemory).toHaveLength(2);
		expect(cpu.snapshot().registers).toEqual(new Array(32).fill(0));
	});

	it("advances Fetch, Decode and Execute as distinct phases", () => {
		const cpu = cpuFor("ADDI x1, x0, 5");

		cpu.stepPhase();
		expect(cpu.snapshot()).toMatchObject({
			phase: "DECODE",
			pc: 4,
			ir: 0x00500093,
			currentInstructionPc: 0,
		});

		cpu.stepPhase();
		expect(cpu.snapshot()).toMatchObject({
			phase: "EXECUTE",
			decoded: { mnemonic: "ADDI", rd: 1, rs1: 0, immediate: 5 },
		});

		cpu.stepPhase();
		expect(cpu.snapshot()).toMatchObject({
			phase: "FETCH",
			pc: 4,
			halted: true,
			instructionCount: 1,
		});
		expect(cpu.snapshot().registers[1]).toBe(5);
	});

	it("executes ADD, SUB, AND and OR with 32-bit signed register semantics", () => {
		const cpu = cpuFor(`
      ADDI x1, x0, -1
      ADDI x2, x0, 7
      ADD x3, x1, x2
      SUB x4, x2, x1
      AND x5, x1, x2
      OR x6, x1, x2
    `);

		cpu.run();

		expect(cpu.snapshot().registers.slice(1, 7)).toEqual([
			-1, 7, 6, 8, 7, -1,
		]);
		expect(cpu.snapshot()).toMatchObject({
			halted: true,
			instructionCount: 6,
			pc: 24,
		});
	});

	it("wraps overflowing arithmetic to signed 32-bit values", () => {
		const cpu = cpuFor("ADD x3, x1, x2\nSUB x4, x1, x2");
		cpu.setRegisterForTesting(1, 0x7fffffff);
		cpu.setRegisterForTesting(2, 1);

		cpu.run();

		expect(cpu.snapshot().registers[3]).toBe(-2147483648);
		expect(cpu.snapshot().registers[4]).toBe(2147483646);
	});

	it("keeps x0 immutable even when an instruction targets it", () => {
		const cpu = cpuFor("ADDI x0, x0, 99\nADD x1, x0, x0");

		cpu.run();

		expect(cpu.snapshot().registers[0]).toBe(0);
		expect(cpu.snapshot().registers[1]).toBe(0);
	});

	it("stores and loads aligned words through data memory", () => {
		const cpu = cpuFor(
			"ADDI x1, x0, 16\nADDI x2, x0, 42\nSW x2, 0(x1)\nLW x3, 0(x1)",
		);

		cpu.run();

		expect(cpu.snapshot().dataMemory).toEqual([{ address: 16, value: 42 }]);
		expect(cpu.snapshot().registers[3]).toBe(42);
	});

	it("reports unaligned and out-of-range memory accesses", () => {
		const unaligned = cpuFor("ADDI x1, x0, 2\nLW x2, 0(x1)");
		expect(() => unaligned.run()).toThrow(CpuError);
		expect(() => unaligned.run()).toThrow("alineada");

		const outOfRange = cpuFor("ADDI x1, x0, -4\nSW x0, 0(x1)");
		expect(() => outOfRange.run()).toThrow("fuera del rango");
	});

	it("takes BEQ relative to the branch instruction PC", () => {
		const cpu = cpuFor(`
      ADDI x1, x0, 5
      ADDI x2, x0, 5
      BEQ x1, x2, 8
      ADDI x3, x0, 99
      ADDI x3, x0, 7
    `);

		cpu.run();

		expect(cpu.snapshot()).toMatchObject({
			pc: 20,
			instructionCount: 4,
			halted: true,
		});
		expect(cpu.snapshot().registers[3]).toBe(7);
		expect(
			cpu
				.snapshot()
				.trace.some((entry) =>
					entry.includes("salto tomado: PC ← 0x00000010"),
				),
		).toBe(true);
	});

	it("continues sequentially when BEQ is not taken", () => {
		const cpu = cpuFor(
			"ADDI x1, x0, 1\nADDI x2, x0, 2\nBEQ x1, x2, 8\nADDI x3, x0, 9",
		);

		cpu.run();

		expect(cpu.snapshot().registers[3]).toBe(9);
		expect(cpu.snapshot()).toMatchObject({ pc: 16, instructionCount: 4 });
	});

	it("nextInstruction completes exactly one instruction from any current phase", () => {
		const cpu = cpuFor("ADDI x1, x0, 1\nADDI x2, x0, 2");
		cpu.stepPhase();
		cpu.nextInstruction();

		expect(cpu.snapshot()).toMatchObject({
			phase: "FETCH",
			instructionCount: 1,
			pc: 4,
			halted: false,
		});
		expect(cpu.snapshot().registers[1]).toBe(1);

		cpu.nextInstruction();
		expect(cpu.snapshot()).toMatchObject({
			instructionCount: 2,
			pc: 8,
			halted: true,
		});
		expect(cpu.snapshot().registers[2]).toBe(2);
	});

	it("reset clears execution state and data but retains the loaded program", () => {
		const cpu = cpuFor("ADDI x1, x0, 5\nSW x1, 0(x0)");
		cpu.run();
		cpu.reset();

		expect(cpu.snapshot()).toMatchObject({
			pc: 0,
			phase: "FETCH",
			instructionCount: 0,
			halted: false,
		});
		expect(cpu.snapshot().registers[1]).toBe(0);
		expect(cpu.snapshot().dataMemory).toEqual([]);
		expect(cpu.snapshot().instructionMemory).toHaveLength(2);
	});

	it("halts safely when no program is loaded or a run limit is exceeded", () => {
		expect(() => new Rv32iCpu().stepPhase()).toThrow(
			"No hay un programa cargado",
		);

		const loop = cpuFor("BEQ x0, x0, 0");
		expect(() => loop.run(5)).toThrow("límite de 5 instrucciones");
	});
});
