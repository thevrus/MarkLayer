import { mock } from 'bun:test';

class RuntimeBase {
  ctx: unknown;
  env: unknown;
  constructor(ctx: unknown, env: unknown) {
    this.ctx = ctx;
    this.env = env;
  }
}

/**
 * `cloudflare:workers` only exists inside workerd. Module mocks outlive the file that set them, so every
 * suite shares this one: a partial copy breaks whichever file runs next. Call it before importing the code.
 */
export function mockWorkersRuntime() {
  mock.module('cloudflare:workers', () => ({
    DurableObject: class extends RuntimeBase {},
    WorkerEntrypoint: class extends RuntimeBase {},
  }));
}
