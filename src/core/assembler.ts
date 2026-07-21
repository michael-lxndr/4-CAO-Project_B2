export type InstructionFormat = "R" | "I" | "S" | "B";
export type Mnemonic =
	| "ADD"
	| "SUB"
	| "AND"
	| "OR"
	| "ADDI"
	| "LW"
	| "SW"
	| "BEQ";

export interface DecodedInstruction {
	word: number;
	mnemonic: Mnemonic;
	format: InstructionFormat;
	opcode: number;
	rd: number | null;
	rs1: number;
	rs2: number | null;
	funct3: number;
	funct7: number | null;
	immediate: number | null;
}

export interface AssembledInstruction extends DecodedInstruction {
	pc: number;
	lineNumber: number;
	source: string;
}

export interface AssembledProgram {
	words: number[];
	instructions: AssembledInstruction[];
}

export class AssemblerError extends Error {
	constructor(
		message: string,
		public readonly lineNumber?: number,
	) {
		super(lineNumber ? `Línea ${lineNumber}: ${message}` : message);
		this.name = "AssemblerError";
	}
}

const R_OPERATIONS: Record<
	"ADD" | "SUB" | "AND" | "OR",
	{ funct3: number; funct7: number }
> = {
	ADD: { funct3: 0b000, funct7: 0b0000000 },
	SUB: { funct3: 0b000, funct7: 0b0100000 },
	AND: { funct3: 0b111, funct7: 0b0000000 },
	OR: { funct3: 0b110, funct7: 0b0000000 },
};

function signExtend(value: number, bits: number): number {
	const shift = 32 - bits;
	return (value << shift) >> shift;
}

function register(token: string): number {
	const match = /^x(\d+)$/i.exec(token.trim());
	if (!match)
		throw new AssemblerError(`Registro inválido: "${token}". Use x0–x31.`);
	const value = Number(match[1]);
	if (value < 0 || value > 31)
		throw new AssemblerError(
			`Registro fuera de rango: x${value}. Use x0–x31.`,
		);
	return value;
}

function immediate(
	token: string,
	min: number,
	max: number,
	kind = "Inmediato",
): number {
	if (!/^-?(?:0x[\da-f]+|\d+)$/i.test(token.trim())) {
		throw new AssemblerError(`${kind} inválido: "${token}".`);
	}
	const value = Number(token);
	if (!Number.isInteger(value) || value < min || value > max) {
		throw new AssemblerError(
			`${kind} fuera de rango: ${token}. Rango permitido: ${min}–${max}.`,
		);
	}
	return value;
}

function splitOperands(text: string, expected: number): string[] {
	const values = text.split(",").map((item) => item.trim());
	if (values.length !== expected || values.some((value) => !value)) {
		throw new AssemblerError(
			`Se esperaban ${expected} operandos separados por comas.`,
		);
	}
	return values;
}

function memoryOperand(token: string): { offset: number; base: number } {
	const match = /^(.+)\((x\d+)\)$/i.exec(token.replace(/\s+/g, ""));
	if (!match)
		throw new AssemblerError(
			`Operando de memoria inválido: "${token}". Use desplazamiento(xN).`,
		);
	return {
		offset: immediate(match[1], -2048, 2047),
		base: register(match[2]),
	};
}

function encodeR(
	mnemonic: keyof typeof R_OPERATIONS,
	operands: string,
): number {
	const [rdToken, rs1Token, rs2Token] = splitOperands(operands, 3);
	const { funct3, funct7 } = R_OPERATIONS[mnemonic];
	return (
		(funct7 << 25) |
		(register(rs2Token) << 20) |
		(register(rs1Token) << 15) |
		(funct3 << 12) |
		(register(rdToken) << 7) |
		0b0110011
	);
}

function encodeI(mnemonic: "ADDI" | "LW", operands: string): number {
	if (mnemonic === "ADDI") {
		const [rdToken, rs1Token, immediateToken] = splitOperands(operands, 3);
		const imm = immediate(immediateToken, -2048, 2047) & 0xfff;
		return (
			(imm << 20) |
			(register(rs1Token) << 15) |
			(register(rdToken) << 7) |
			0b0010011
		);
	}
	const [rdToken, addressToken] = splitOperands(operands, 2);
	const { offset, base } = memoryOperand(addressToken);
	return (
		((offset & 0xfff) << 20) |
		(base << 15) |
		(0b010 << 12) |
		(register(rdToken) << 7) |
		0b0000011
	);
}

function encodeS(operands: string): number {
	const [rs2Token, addressToken] = splitOperands(operands, 2);
	const { offset, base } = memoryOperand(addressToken);
	const imm = offset & 0xfff;
	return (
		(((imm >>> 5) & 0x7f) << 25) |
		(register(rs2Token) << 20) |
		(base << 15) |
		(0b010 << 12) |
		((imm & 0x1f) << 7) |
		0b0100011
	);
}

function encodeB(operands: string): number {
	const [rs1Token, rs2Token, immediateToken] = splitOperands(operands, 3);
	const offset = immediate(
		immediateToken,
		-4096,
		4094,
		"Desplazamiento de rama",
	);
	if (offset % 2 !== 0)
		throw new AssemblerError(
			"El desplazamiento de BEQ debe ser múltiplo de 2.",
		);
	const imm = offset & 0x1fff;
	return (
		(((imm >>> 12) & 1) << 31) |
		(((imm >>> 5) & 0x3f) << 25) |
		(register(rs2Token) << 20) |
		(register(rs1Token) << 15) |
		(((imm >>> 1) & 0xf) << 8) |
		(((imm >>> 11) & 1) << 7) |
		0b1100011
	);
}

function encodeLine(source: string): number {
	const match = /^(\w+)\s+(.+)$/.exec(source.trim());
	if (!match)
		throw new AssemblerError("Faltan la instrucción o sus operandos.");
	const mnemonic = match[1].toUpperCase();
	const operands = match[2];
	if (mnemonic in R_OPERATIONS)
		return encodeR(mnemonic as keyof typeof R_OPERATIONS, operands);
	if (mnemonic === "ADDI" || mnemonic === "LW")
		return encodeI(mnemonic, operands);
	if (mnemonic === "SW") return encodeS(operands);
	if (mnemonic === "BEQ") return encodeB(operands);
	throw new AssemblerError(`Instrucción no soportada: ${mnemonic}.`);
}

export function assemble(source: string): AssembledProgram {
	const instructions: AssembledInstruction[] = [];
	for (const [index, rawLine] of source.split(/\r?\n/).entries()) {
		const normalized = rawLine.replace(/#.*$/, "").trim();
		if (!normalized) continue;
		try {
			const word = encodeLine(normalized) | 0;
			instructions.push({
				...decodeWord(word),
				pc: instructions.length * 4,
				lineNumber: index + 1,
				source: normalized,
			});
		} catch (error) {
			if (error instanceof AssemblerError)
				throw new AssemblerError(error.message, index + 1);
			throw error;
		}
	}
	if (instructions.length === 0)
		throw new AssemblerError("El programa no contiene instrucciones.");
	return { words: instructions.map(({ word }) => word), instructions };
}

export function decodeWord(word: number): DecodedInstruction {
	const unsigned = word >>> 0;
	const opcode = unsigned & 0x7f;
	const rd = (unsigned >>> 7) & 0x1f;
	const funct3 = (unsigned >>> 12) & 0x7;
	const rs1 = (unsigned >>> 15) & 0x1f;
	const rs2 = (unsigned >>> 20) & 0x1f;
	const funct7 = (unsigned >>> 25) & 0x7f;

	if (opcode === 0b0110011) {
		const entry = Object.entries(R_OPERATIONS).find(
			([, code]) => code.funct3 === funct3 && code.funct7 === funct7,
		);
		if (entry) {
			return {
				word: word | 0,
				mnemonic: entry[0] as Mnemonic,
				format: "R",
				opcode,
				rd,
				rs1,
				rs2,
				funct3,
				funct7,
				immediate: null,
			};
		}
	}
	if (opcode === 0b0010011 && funct3 === 0) {
		return {
			word: word | 0,
			mnemonic: "ADDI",
			format: "I",
			opcode,
			rd,
			rs1,
			rs2: null,
			funct3,
			funct7: null,
			immediate: signExtend(unsigned >>> 20, 12),
		};
	}
	if (opcode === 0b0000011 && funct3 === 0b010) {
		return {
			word: word | 0,
			mnemonic: "LW",
			format: "I",
			opcode,
			rd,
			rs1,
			rs2: null,
			funct3,
			funct7: null,
			immediate: signExtend(unsigned >>> 20, 12),
		};
	}
	if (opcode === 0b0100011 && funct3 === 0b010) {
		const imm = (((unsigned >>> 25) & 0x7f) << 5) | ((unsigned >>> 7) & 0x1f);
		return {
			word: word | 0,
			mnemonic: "SW",
			format: "S",
			opcode,
			rd: null,
			rs1,
			rs2,
			funct3,
			funct7: null,
			immediate: signExtend(imm, 12),
		};
	}
	if (opcode === 0b1100011 && funct3 === 0) {
		const imm =
			(((unsigned >>> 31) & 1) << 12) |
			(((unsigned >>> 7) & 1) << 11) |
			(((unsigned >>> 25) & 0x3f) << 5) |
			(((unsigned >>> 8) & 0xf) << 1);
		return {
			word: word | 0,
			mnemonic: "BEQ",
			format: "B",
			opcode,
			rd: null,
			rs1,
			rs2,
			funct3,
			funct7: null,
			immediate: signExtend(imm, 13),
		};
	}
	throw new AssemblerError(
		`Instrucción no soportada: 0x${unsigned.toString(16).padStart(8, "0")}.`,
	);
}
