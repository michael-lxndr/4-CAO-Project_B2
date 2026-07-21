import type {
	AssembledInstruction,
	AssembledProgram,
	DecodedInstruction,
	Mnemonic,
} from "./assembler";
import { decodeWord } from "./assembler";

export type CpuPhase = "FETCH" | "DECODE" | "EXECUTE";

export interface MemoryCell {
	address: number;
	value: number;
}

export interface CpuSnapshot {
	phase: CpuPhase;
	pc: number;
	ir: number | null;
	currentInstructionPc: number | null;
	decoded: DecodedInstruction | null;
	registers: number[];
	instructionMemory: AssembledInstruction[];
	dataMemory: MemoryCell[];
	halted: boolean;
	instructionCount: number;
	trace: string[];
	lastEffect: string;
}

export class CpuError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "CpuError";
	}
}

const DATA_MEMORY_SIZE = 4096;
const TRACE_LIMIT = 200;

function hex(value: number): string {
	return `0x${(value >>> 0).toString(16).padStart(8, "0")}`;
}

export class Rv32iCpu {
	private program: AssembledProgram | null = null;
	private readonly registers = new Int32Array(32);
	private readonly dataMemory = new Map<number, number>();
	private phase: CpuPhase = "FETCH";
	private pc = 0;
	private ir: number | null = null;
	private currentInstructionPc: number | null = null;
	private decoded: DecodedInstruction | null = null;
	private halted = false;
	private instructionCount = 0;
	private trace: string[] = [];
	private lastEffect = "Cargá un programa para comenzar.";

	loadProgram(program: AssembledProgram): void {
		this.program = {
			words: [...program.words],
			instructions: program.instructions.map((instruction) => ({
				...instruction,
			})),
		};
		this.reset();
		this.addTrace(
			`Programa cargado: ${program.words.length} instrucciones (${program.words.length * 4} bytes).`,
		);
		this.lastEffect =
			"Programa ensamblado y cargado en la memoria de instrucciones.";
	}

	reset(): void {
		this.registers.fill(0);
		this.dataMemory.clear();
		this.phase = "FETCH";
		this.pc = 0;
		this.ir = null;
		this.currentInstructionPc = null;
		this.decoded = null;
		this.halted = false;
		this.instructionCount = 0;
		this.trace = [];
		this.lastEffect = this.program
			? "CPU reiniciada. FETCH está listo en PC = 0."
			: "Cargá un programa para comenzar.";
	}

	stepPhase(): void {
		this.ensureRunnable();
		if (this.phase === "FETCH") this.fetch();
		else if (this.phase === "DECODE") this.decode();
		else this.execute();
	}

	nextInstruction(): void {
		this.ensureRunnable();
		const targetCount = this.instructionCount + 1;
		while (!this.halted && this.instructionCount < targetCount)
			this.stepPhase();
	}

	run(maxInstructions = 10_000): void {
		this.ensureRunnable();
		const initialCount = this.instructionCount;
		while (!this.halted) {
			if (this.instructionCount - initialCount >= maxInstructions) {
				throw new CpuError(
					`Ejecución detenida: se alcanzó el límite de ${maxInstructions} instrucciones.`,
				);
			}
			this.nextInstruction();
		}
	}

	setRegisterForTesting(index: number, value: number): void {
		if (!Number.isInteger(index) || index < 0 || index > 31)
			throw new CpuError("Índice de registro inválido.");
		if (index !== 0) this.registers[index] = value | 0;
	}

	snapshot(): CpuSnapshot {
		return {
			phase: this.phase,
			pc: this.pc,
			ir: this.ir,
			currentInstructionPc: this.currentInstructionPc,
			decoded: this.decoded ? { ...this.decoded } : null,
			registers: Array.from(this.registers),
			instructionMemory:
				this.program?.instructions.map((instruction) => ({
					...instruction,
				})) ?? [],
			dataMemory: [...this.dataMemory.entries()]
				.filter(([, value]) => value !== 0)
				.sort(([left], [right]) => left - right)
				.map(([address, value]) => ({ address, value })),
			halted: this.halted,
			instructionCount: this.instructionCount,
			trace: [...this.trace],
			lastEffect: this.lastEffect,
		};
	}

	private ensureRunnable(): void {
		if (!this.program) throw new CpuError("No hay un programa cargado.");
		if (this.halted)
			throw new CpuError(
				"La ejecución ya finalizó. Reiniciá o cargá otro programa.",
			);
	}

	private fetch(): void {
		const index = this.instructionIndex(this.pc);
		this.currentInstructionPc = this.pc;
		this.ir = this.program!.words[index] | 0;
		this.decoded = null;
		this.pc = (this.pc + 4) | 0;
		this.phase = "DECODE";
		this.lastEffect = `IR ← MemInstr[${hex(this.currentInstructionPc)}]; PC ← ${hex(this.pc)}.`;
		this.addTrace(
			`FETCH @ ${hex(this.currentInstructionPc)}: IR ← ${hex(this.ir)}; PC ← ${hex(this.pc)}.`,
		);
	}

	private decode(): void {
		if (this.ir === null)
			throw new CpuError("IR está vacío; no se puede decodificar.");
		this.decoded = decodeWord(this.ir);
		this.phase = "EXECUTE";
		const fields = [`rs1=x${this.decoded.rs1}`];
		if (this.decoded.rs2 !== null) fields.push(`rs2=x${this.decoded.rs2}`);
		if (this.decoded.rd !== null) fields.push(`rd=x${this.decoded.rd}`);
		if (this.decoded.immediate !== null)
			fields.push(`imm=${this.decoded.immediate}`);
		this.lastEffect = `Unidad de control: ${this.decoded.mnemonic} (${this.decoded.format}); ${fields.join(", ")}.`;
		this.addTrace(`DECODE: ${this.decoded.mnemonic} [${fields.join(", ")}].`);
	}

	private execute(): void {
		if (!this.decoded || this.currentInstructionPc === null)
			throw new CpuError(
				"No hay una instrucción decodificada para ejecutar.",
			);
		const instruction = this.decoded;
		const effect = this.executeInstruction(instruction);
		this.registers[0] = 0;
		this.instructionCount += 1;
		this.phase = "FETCH";
		this.decoded = null;
		this.lastEffect = effect;
		this.addTrace(`EXECUTE ${instruction.mnemonic}: ${effect}`);
		this.updateHaltedState();
	}

	private executeInstruction(instruction: DecodedInstruction): string {
		const lhs = this.registers[instruction.rs1];
		const rhs =
			instruction.rs2 === null ? 0 : this.registers[instruction.rs2];
		const destination = instruction.rd;
		switch (instruction.mnemonic) {
			case "ADD":
				return this.writeRegister(
					destination!,
					(lhs + rhs) | 0,
					"ALU: suma",
				);
			case "SUB":
				return this.writeRegister(
					destination!,
					(lhs - rhs) | 0,
					"ALU: resta",
				);
			case "AND":
				return this.writeRegister(destination!, lhs & rhs, "ALU: AND");
			case "OR":
				return this.writeRegister(destination!, lhs | rhs, "ALU: OR");
			case "ADDI":
				return this.writeRegister(
					destination!,
					(lhs + instruction.immediate!) | 0,
					"ALU: suma inmediata",
				);
			case "LW": {
				const address = (lhs + instruction.immediate!) | 0;
				this.validateDataAddress(address);
				const value = this.dataMemory.get(address) ?? 0;
				return `${this.writeRegister(destination!, value, "Carga")}; MemDatos[${hex(address)}] = ${value}.`;
			}
			case "SW": {
				const address = (lhs + instruction.immediate!) | 0;
				this.validateDataAddress(address);
				this.dataMemory.set(address, rhs | 0);
				return `MemDatos[${hex(address)}] ← x${instruction.rs2} (${rhs}).`;
			}
			case "BEQ": {
				if (lhs !== rhs)
					return `Comparación ${lhs} ≠ ${rhs}; salto no tomado, PC = ${hex(this.pc)}.`;
				const target =
					(this.currentInstructionPc! + instruction.immediate!) | 0;
				if (target % 4 !== 0)
					throw new CpuError(
						`Destino de salto no alineado a 4 bytes: ${hex(target)}.`,
					);
				this.validateInstructionAddress(target, true);
				this.pc = target;
				return `Comparación ${lhs} = ${rhs}; salto tomado: PC ← ${hex(target)}.`;
			}
			default:
				return this.unreachable(instruction.mnemonic);
		}
	}

	private writeRegister(
		index: number,
		value: number,
		operation: string,
	): string {
		if (index === 0)
			return `${operation}; escritura en x0 ignorada (x0 permanece en 0).`;
		this.registers[index] = value | 0;
		return `${operation}; x${index} ← ${this.registers[index]}.`;
	}

	private updateHaltedState(): void {
		const endAddress = this.program!.words.length * 4;
		if (this.pc === endAddress) {
			this.halted = true;
			this.lastEffect += " Fin del programa.";
			this.addTrace(
				`HALT: PC alcanzó el final del programa (${hex(this.pc)}).`,
			);
		} else {
			this.validateInstructionAddress(this.pc, false);
		}
	}

	private instructionIndex(address: number): number {
		this.validateInstructionAddress(address, false);
		return address / 4;
	}

	private validateInstructionAddress(
		address: number,
		allowEnd: boolean,
	): void {
		const endAddress = this.program!.words.length * 4;
		const maximum = allowEnd ? endAddress : endAddress - 4;
		if (address % 4 !== 0)
			throw new CpuError(`PC no alineado a 4 bytes: ${hex(address)}.`);
		if (address < 0 || address > maximum)
			throw new CpuError(
				`PC fuera de la memoria de instrucciones: ${hex(address)}.`,
			);
	}

	private validateDataAddress(address: number): void {
		if (address % 4 !== 0)
			throw new CpuError(
				`Acceso a memoria no alineada: ${hex(address)}. LW/SW requieren múltiplos de 4.`,
			);
		if (address < 0 || address > DATA_MEMORY_SIZE - 4) {
			throw new CpuError(
				`Dirección de datos fuera del rango 0–${DATA_MEMORY_SIZE - 4}: ${hex(address)}.`,
			);
		}
	}

	private addTrace(message: string): void {
		this.trace.push(message);
		if (this.trace.length > TRACE_LIMIT) this.trace.shift();
	}

	private unreachable(mnemonic: Mnemonic): never {
		throw new CpuError(`Instrucción no implementada: ${mnemonic}.`);
	}
}
