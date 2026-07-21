import { describe, expect, it } from "vitest";
import { AssemblerError, assemble, decodeWord } from "./assembler";

describe("assembler", () => {
	it("encodes and decodes R-type arithmetic instructions", () => {
		const program = assemble(
			"ADD x3, x1, x2\nSUB x4, x1, x2\nAND x5, x1, x2\nOR x6, x1, x2",
		);

		expect(program.words.map((word) => word >>> 0)).toEqual([
			0x002081b3, 0x40208233, 0x0020f2b3, 0x0020e333,
		]);
		expect(decodeWord(program.words[1])).toMatchObject({
			mnemonic: "SUB",
			format: "R",
			rd: 4,
			rs1: 1,
			rs2: 2,
			funct3: 0,
			funct7: 0x20,
		});
	});

	it("encodes signed I-type immediates and memory operands", () => {
		const program = assemble("ADDI x7, x1, -12\nLW x8, -4(x2)");

		expect(program.words.map((word) => word >>> 0)).toEqual([
			0xff408393, 0xffc12403,
		]);
		expect(decodeWord(program.words[0])).toMatchObject({
			mnemonic: "ADDI",
			format: "I",
			rd: 7,
			rs1: 1,
			immediate: -12,
		});
	});

	it("encodes S and B immediates using the RV32I bit layout", () => {
		const program = assemble("SW x2, 16(x1)\nBEQ x1, x2, -8");

		expect(program.words.map((word) => word >>> 0)).toEqual([
			0x0020a823, 0xfe208ce3,
		]);
		expect(decodeWord(program.words[0])).toMatchObject({
			mnemonic: "SW",
			format: "S",
			rs1: 1,
			rs2: 2,
			immediate: 16,
		});
		expect(decodeWord(program.words[1])).toMatchObject({
			mnemonic: "BEQ",
			format: "B",
			rs1: 1,
			rs2: 2,
			immediate: -8,
		});
	});

	it("rejects invalid registers, immediate ranges, branch alignment and unknown instructions", () => {
		const invalidSources = [
			"ADD x32, x1, x2",
			"ADDI x1, x0, 2048",
			"BEQ x1, x2, 3",
			"MUL x1, x2, x3",
		];

		for (const source of invalidSources) {
			expect(() => assemble(source)).toThrow(AssemblerError);
		}
	});

	it("ignores comments and blank lines while retaining source-line metadata", () => {
		const program = assemble(
			"# init\n\nADDI x1, x0, 5 # value\nADD x2, x1, x1",
		);

		expect(program.words).toHaveLength(2);
		expect(
			program.instructions.map(({ pc, lineNumber, source }) => ({
				pc,
				lineNumber,
				source,
			})),
		).toEqual([
			{ pc: 0, lineNumber: 3, source: "ADDI x1, x0, 5" },
			{ pc: 4, lineNumber: 4, source: "ADD x2, x1, x1" },
		]);
	});

	it("rejects unsupported machine words during decoding", () => {
		expect(() => decodeWord(0xffffffff)).toThrow("Instrucción no soportada");
	});
});
