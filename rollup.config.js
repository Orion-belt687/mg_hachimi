import typescript from '@rollup/plugin-typescript';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import terser from '@rollup/plugin-terser';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const chartModule = 'virtual:hachimi-charts';
const chartDirectory = 'cfg/maps/mg_hachimi_charts';

function bundleCharts() {
  return {
    name: 'hachimi-charts',
    resolveId(id) {
      if (id === chartModule) return '\0' + chartModule;
    },
    load(id) {
      if (id !== '\0' + chartModule) return;

      this.addWatchFile(chartDirectory);
      const files = readdirSync(chartDirectory).filter(name => /^_m_\d+\.cfg$/.test(name));
      if (!files.length) this.error('No numbered chart files found.');
      const instructions = [];
      for (let index = 0; index < files.length; index++) {
        const file = join(chartDirectory, `_m_${index}.cfg`);
        this.addWatchFile(file);
        for (const [lineIndex, line] of readFileSync(file, 'utf8').split(/\r?\n/).entries()) {
          const text = line.trim();
          if (!text || text.startsWith('//')) continue;
          const command = /^ent_fire pulseent ScrIns "(.*)"$/.exec(text)?.[1];
          if (!command) this.error(`Unexpected chart instruction at ${file}:${lineIndex + 1}`);
          if (command !== 'Next') instructions.push(command);
        }
      }
      return `export default ${JSON.stringify(instructions)};`;
    },
  };
}

export default {
  input: './scripts/src/main.ts',
  output: {
    dir: './maps/scripts/',
    format: 'es',
    entryFileNames: '[name].vjs',
  },
  plugins: [bundleCharts(), typescript({
    // include: ['./scripts/types/point_script.d.ts', './scripts/src/main.ts'],
    tsconfig: './tsconfig.json',
  }), nodeResolve(), terser()],
  external: ['cs_script/point_script'],
};
