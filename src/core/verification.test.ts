import { describe, expect, it } from "vitest";
import { EXAMPLES } from "./examples";
import { runAllValidations, runValidation } from "./verification";

describe("repeatable production-core validation", () => {
	it("validates the arithmetic program with exact register and counter data", () => {
		const result = runValidation(EXAMPLES.arithmetic);

		expect(result).toMatchObject({
			id: "arithmetic",
			passed: true,
			pc: 16,
			instructionCount: 4,
			registers: { x1: 5, x2: 3, x3: 8, x4: 2 },
			dataMemory: [],
		});
		expect(result.checks.every(({ passed }) => passed)).toBe(true);
		expect(result.checks).toEqual(
			expect.arrayContaining([
				{ label: "PC final", expected: 16, actual: 16, passed: true },
				{
					label: "Instrucciones ejecutadas",
					expected: 4,
					actual: 4,
					passed: true,
				},
				{
					label: "Secuencia de PC ejecutados",
					expected: "[0,4,8,12]",
					actual: "[0,4,8,12]",
					passed: true,
				},
			]),
		);
	});

	it("validates memory writes and reads using the actual CPU data map", () => {
		const result = runValidation(EXAMPLES.memory);

		expect(result).toMatchObject({
			id: "memory",
			passed: true,
			pc: 16,
			instructionCount: 4,
			registers: { x1: 16, x2: 42, x3: 42 },
			dataMemory: [{ address: 16, value: 42 }],
		});
		expect(result.checks).toEqual(
			expect.arrayContaining([
				{ label: "PC final", expected: 16, actual: 16, passed: true },
				{
					label: "Instrucciones ejecutadas",
					expected: 4,
					actual: 4,
					passed: true,
				},
				{
					label: "Secuencia de PC ejecutados",
					expected: "[0,4,8,12]",
					actual: "[0,4,8,12]",
					passed: true,
				},
			]),
		);
	});

	it("validates that the taken branch skips PC 12", () => {
		const result = runValidation(EXAMPLES.branch);

		expect(result).toMatchObject({
			id: "branch",
			passed: true,
			pc: 20,
			instructionCount: 4,
			registers: { x1: 5, x2: 5, x3: 7 },
		});
		expect(result.executedPcs).toEqual([0, 4, 8, 16]);
		expect(result.executedPcs).not.toContain(12);
		expect(result.checks).toEqual(
			expect.arrayContaining([
				{ label: "PC final", expected: 20, actual: 20, passed: true },
				{
					label: "Instrucciones ejecutadas",
					expected: 4,
					actual: 4,
					passed: true,
				},
				{
					label: "Secuencia de PC ejecutados",
					expected: "[0,4,8,16]",
					actual: "[0,4,8,16]",
					passed: true,
				},
			]),
		);
	});

	it("fails standalone validation when reported control-flow evidence differs from expectations", () => {
		const wrongExpectedPc = { ...EXAMPLES.arithmetic, expectedFinalPc: 12 };
		const wrongExpectedCount = {
			...EXAMPLES.memory,
			expectedInstructionCount: 5,
		};
		const wrongExpectedSequence = {
			...EXAMPLES.branch,
			expectedExecutedPcs: [0, 4, 8, 12, 16],
		};

		expect(runValidation(wrongExpectedPc).passed).toBe(false);
		expect(runValidation(wrongExpectedCount).passed).toBe(false);
		expect(runValidation(wrongExpectedSequence).passed).toBe(false);
	});

	it("reports a combined 100% summary only when all real checks pass", () => {
		const report = runAllValidations();

		expect(report.summary).toEqual({
			programs: 3,
			passed: 3,
			failed: 0,
			accuracyPercent: 100,
		});
		expect(report.results.map(({ id, passed }) => ({ id, passed }))).toEqual([
			{ id: "arithmetic", passed: true },
			{ id: "memory", passed: true },
			{ id: "branch", passed: true },
		]);
	});
});
