// Takes the median of each measurement over several result files of one benchmark, for numbers that
// do not depend on which run was the lucky one.
//
// Run: node tools/bench/median.mjs out.json run1.json run2.json run3.json
import { readFileSync, writeFileSync } from 'node:fs';

const [out, ...files] = process.argv.slice(2);
if (!out || !files.length) { console.error('usage: node tools/bench/median.mjs out.json run.json...'); process.exit(1); }
const runs = files.map(f => JSON.parse(readFileSync(f, 'utf8')));
const results = {};
for (const name of Object.keys(runs[0].results)) {
	const values = runs.map(r => r.results[name]?.value).filter(v => typeof v === 'number').sort((a, b) => a - b);
	results[name] = { value: values[values.length >> 1], unit: runs[0].results[name].unit, runs: values };
}
writeFileSync(out, JSON.stringify({ ...runs[0], runs: files.length, results }, null, '\t'));
console.log(`wrote ${out}: the median of ${files.length} runs`);
