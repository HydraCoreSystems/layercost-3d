/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === '__tests__' ? [] : files(join(dir, e.name))) : [join(dir, e.name)]
  );

describe('long dashes', () => {
  it('only appear in comments or in the Apple branch of forStore', () => {
    const offenders = [...files('app'), ...files('src')].flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line) =>
          line
            .replace(/forStore\((['`])(?:(?!\1).)*\1/g, '')
            .replace(/^\s*(\/\/|\/?\*).*|\{\/\*.*?\*\/\}/g, '')
        )
        .filter((line) => /[–—]/.test(line))
        .map((line) => `${file}: ${line.trim()}`)
    );
    expect(offenders).toEqual([]);
  });
});
