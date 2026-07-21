export interface RegisterExpectation {
	register: number;
	value: number;
}

export interface MemoryExpectation {
	address: number;
	value: number;
}

export interface ExampleProgram {
	id: "arithmetic" | "memory" | "branch";
	title: string;
	description: string;
	source: string;
	expectedRegisters: RegisterExpectation[];
	expectedMemory: MemoryExpectation[];
	expectedFinalPc: number;
	expectedInstructionCount: number;
	expectedExecutedPcs: number[];
	skippedPcs?: number[];
}

export const EXAMPLES: Record<ExampleProgram["id"], ExampleProgram> = {
	arithmetic: {
		id: "arithmetic",
		title: "Aritmética: ADD y SUB",
		description: "Carga 5 y 3, calcula la suma en x3 y la resta en x4.",
		source: `ADDI x1, x0, 5
ADDI x2, x0, 3
ADD x3, x1, x2
SUB x4, x1, x2`,
		expectedRegisters: [
			{ register: 1, value: 5 },
			{ register: 2, value: 3 },
			{ register: 3, value: 8 },
			{ register: 4, value: 2 },
		],
		expectedMemory: [],
		expectedFinalPc: 16,
		expectedInstructionCount: 4,
		expectedExecutedPcs: [0, 4, 8, 12],
	},
	memory: {
		id: "memory",
		title: "Memoria: SW y LW",
		description: "Guarda 42 en la dirección 16 y lo vuelve a cargar en x3.",
		source: `ADDI x1, x0, 16
ADDI x2, x0, 42
SW x2, 0(x1)
LW x3, 0(x1)`,
		expectedRegisters: [
			{ register: 1, value: 16 },
			{ register: 2, value: 42 },
			{ register: 3, value: 42 },
		],
		expectedMemory: [{ address: 16, value: 42 }],
		expectedFinalPc: 16,
		expectedInstructionCount: 4,
		expectedExecutedPcs: [0, 4, 8, 12],
	},
	branch: {
		id: "branch",
		title: "Salto: BEQ tomado",
		description:
			"Compara dos valores iguales, salta de PC 8 a PC 16 y omite PC 12.",
		source: `ADDI x1, x0, 5
ADDI x2, x0, 5
BEQ x1, x2, 8
ADDI x3, x0, 99
ADDI x3, x0, 7`,
		expectedRegisters: [
			{ register: 1, value: 5 },
			{ register: 2, value: 5 },
			{ register: 3, value: 7 },
		],
		expectedMemory: [],
		expectedFinalPc: 20,
		expectedInstructionCount: 4,
		expectedExecutedPcs: [0, 4, 8, 16],
		skippedPcs: [12],
	},
};

export const EXAMPLE_LIST = Object.values(EXAMPLES);
