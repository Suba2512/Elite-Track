import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tsxCli = path.resolve('node_modules', 'tsx', 'dist', 'cli.mjs');
const tempDbPath = path.join(os.tmpdir(), `elite-track-ci-${process.pid}.sqlite`);
const sharedEnv = {
  ...process.env,
  OBJ3_DISABLE_REMOTE_SYNC: 'true',
  DATABASE_PATH: tempDbPath,
};

function runTsx(label, args, extraEnv = process.env) {
  console.log(`\n=== ${label} ===`);
  const result = spawnSync(process.execPath, [tsxCli, ...args], {
    stdio: 'inherit',
    env: extraEnv,
  });
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status ?? 1}`);
  }
}

function cleanupTempDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${tempDbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
    }
  }
}

const frontendTestFiles = fs
  .readdirSync(path.resolve('src', 'utils'))
  .filter((name) => name.endsWith('.test.ts'))
  .sort()
  .map((name) => path.join('src', 'utils', name));

try {
  cleanupTempDb();
  runTsx('1/3 Frontend Unit & Security Tests', ['--test', ...frontendTestFiles]);
  runTsx('2/3 Backend System Tests', ['Obj3/src/tests/runAllTests.ts'], sharedEnv);
  runTsx('3/3 Backend Security Tests', ['Obj3/src/tests/securityTests.ts'], sharedEnv);
  console.log('\nAll frontend, backend system, and security test suites passed cleanly.');
} finally {
  cleanupTempDb();
}
