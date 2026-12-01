// Prints two benchmark result files side by side.
// Run: node tools/bench/compare.mjs before.json after.json [--md]
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2, 4).map(f => JSON.parse(readFileSync(f, 'utf8')).results);
const md = process.argv.includes('--md');
const fmt = r => (r ? `${r.value} ${r.unit}` : '–');
const names = [...new Set([...Object.keys(a), ...Object.keys(b)])];
if (md) console.log('| Measurement | Before | After | Change |\n| --- | ---: | ---: | ---: |');
for (const name of names) {
	const x = a[name], y = b[name];
	let change = '';
	if (x && y && x.unit === y.unit && x.unit !== 'yes=1' && x.unit !== 'rows' && x.value > 0 && y.value > 0) {
		const ratio = x.value / y.value;
		change = ratio >= 1.15 ? `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}× less` : ratio <= 0.87 ? `${(1 / ratio).toFixed(1)}× more` : 'same';
	}
	console.log(md ? `| ${name} | ${fmt(x)} | ${fmt(y)} | ${change} |` : `${name.padEnd(62)} ${fmt(x).padStart(14)} ${fmt(y).padStart(14)}  ${change}`);
}
