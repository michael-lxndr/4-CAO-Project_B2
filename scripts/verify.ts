import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { runAllValidations } from "../src/core/verification";

const report = runAllValidations();
const outputDirectory = resolve("verification");
const outputFile = resolve(outputDirectory, "latest-results.json");

await mkdir(outputDirectory, { recursive: true });
await writeFile(outputFile, `${JSON.stringify(report, null, 2)}\n`, "utf8");

console.log("RV32I_VALIDATION_REPORT");
for (const result of report.results) {
	console.log(
		JSON.stringify({
			program: result.id,
			passed: result.passed,
			registers: result.registers,
			dataMemory: result.dataMemory,
			pc: result.pc,
			instructionCount: result.instructionCount,
			executedPcs: result.executedPcs,
			checks: result.checks,
		}),
	);
}
console.log(`SUMMARY ${JSON.stringify(report.summary)}`);
console.log(`JSON ${outputFile}`);

if (report.summary.failed > 0) process.exitCode = 1;
