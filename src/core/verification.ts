import { assemble } from "./assembler";
import { Rv32iCpu } from "./cpu";
import { EXAMPLE_LIST, type ExampleProgram } from "./examples";

export interface ValidationCheck {
	label: string;
	expected: number | string;
	actual: number | string;
	passed: boolean;
}

export interface ValidationResult {
	id: ExampleProgram["id"];
	title: string;
	passed: boolean;
	pc: number;
	instructionCount: number;
	registers: Record<string, number>;
	dataMemory: Array<{ address: number; value: number }>;
	executedPcs: number[];
	checks: ValidationCheck[];
}

export interface ValidationReport {
	generatedBy: string;
	results: ValidationResult[];
	summary: {
		programs: number;
		passed: number;
		failed: number;
		accuracyPercent: number;
	};
}

function executedPcsFromTrace(trace: string[]): number[] {
	return trace.flatMap((entry) => {
		const match = /^FETCH @ 0x([0-9a-f]{8})/.exec(entry);
		return match ? [Number.parseInt(match[1], 16)] : [];
	});
}

function createCheck(
	label: string,
	expected: number | string,
	actual: number | string,
): ValidationCheck {
	return { label, expected, actual, passed: actual === expected };
}

export function runValidation(example: ExampleProgram): ValidationResult {
	const cpu = new Rv32iCpu();
	cpu.loadProgram(assemble(example.source));
	cpu.run();
	const snapshot = cpu.snapshot();
	const executedPcs = executedPcsFromTrace(snapshot.trace);
	const checks: ValidationCheck[] = example.expectedRegisters.map(
		({ register, value }) => ({
			label: `x${register}`,
			expected: value,
			actual: snapshot.registers[register],
			passed: snapshot.registers[register] === value,
		}),
	);

	for (const { address, value } of example.expectedMemory) {
		const actual =
			snapshot.dataMemory.find((cell) => cell.address === address)?.value ??
			0;
		checks.push({
			label: `Mem[${address}]`,
			expected: value,
			actual,
			passed: actual === value,
		});
	}
	for (const skippedPc of example.skippedPcs ?? []) {
		const wasSkipped = !executedPcs.includes(skippedPc);
		checks.push({
			label: `PC ${skippedPc} omitido`,
			expected: "sí",
			actual: wasSkipped ? "sí" : "no",
			passed: wasSkipped,
		});
	}
	checks.push(
		createCheck("PC final", example.expectedFinalPc, snapshot.pc),
		createCheck(
			"Instrucciones ejecutadas",
			example.expectedInstructionCount,
			snapshot.instructionCount,
		),
	);
	const expectedPcSequence = JSON.stringify(example.expectedExecutedPcs);
	const actualPcSequence = JSON.stringify(executedPcs);
	checks.push(
		createCheck(
			"Secuencia de PC ejecutados",
			expectedPcSequence,
			actualPcSequence,
		),
	);

	return {
		id: example.id,
		title: example.title,
		passed: checks.every(({ passed }) => passed),
		pc: snapshot.pc,
		instructionCount: snapshot.instructionCount,
		registers: Object.fromEntries(
			example.expectedRegisters.map(({ register }) => [
				`x${register}`,
				snapshot.registers[register],
			]),
		),
		dataMemory: snapshot.dataMemory,
		executedPcs,
		checks,
	};
}

export function runAllValidations(): ValidationReport {
	const results = EXAMPLE_LIST.map(runValidation);
	const passed = results.filter((result) => result.passed).length;
	return {
		generatedBy: "RV32I Simulator production core",
		results,
		summary: {
			programs: results.length,
			passed,
			failed: results.length - passed,
			accuracyPercent: Math.round((passed / results.length) * 100),
		},
	};
}
