import "../bun-compat.js";
let bunTest: Record<string, unknown> | undefined;
if (typeof process !== "undefined" && Boolean(process.versions?.bun)) {
  try {
    bunTest = await import("bun:test");
  } catch {
    // Non-test Bun runtime environment
  }
}

export interface TestMatchers {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toStrictEqual(expected: unknown): void;
  toContain(expected: unknown): void;
  toContainEqual(expected: unknown): void;
  toHaveLength(expected: number): void;
  toHaveProperty(path: string | string[], value?: unknown): void;
  toMatch(expected: string | RegExp): void;
  toMatchObject(expected: object): void;
  toThrow(expected?: unknown): void;
  toThrowError(expected?: unknown): void;
  toBeDefined(): void;
  toBeUndefined(): void;
  toBeNull(): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toBeGreaterThan(expected: number): void;
  toBeGreaterThanOrEqual(expected: number): void;
  toBeLessThan(expected: number): void;
  toBeLessThanOrEqual(expected: number): void;
  toBeCloseTo(expected: number, numDigits?: number): void;
  toBeInstanceOf(expected: unknown): void;
  toHaveBeenCalled(): void;
  toHaveBeenCalledTimes(expected: number): void;
  toHaveBeenCalledWith(...expected: unknown[]): void;
  toHaveBeenLastCalledWith(...expected: unknown[]): void;
  toHaveBeenNthCalledWith(nth: number, ...expected: unknown[]): void;
  toHaveReturned(): void;
  toHaveReturnedTimes(expected: number): void;
  toHaveReturnedWith(expected: unknown): void;
  toMatchSnapshot(hint?: string): void;
  toMatchInlineSnapshot(snapshot?: string): void;
  readonly not: TestMatchers;
  readonly resolves: TestMatchers;
  readonly rejects: TestMatchers;
}

export type ExpectFunction = (actual: unknown) => TestMatchers;

export interface TestFunction {
  (name: string, fn: () => unknown, timeout?: number): void;
  only(name: string, fn: () => unknown, timeout?: number): void;
  skip(name: string, fn: () => unknown, timeout?: number): void;
  todo(name: string): void;
  each(
    cases: readonly unknown[],
  ): (
    name: string,
    fn: (...args: unknown[]) => unknown,
    timeout?: number,
  ) => void;
}

export interface DescribeFunction {
  (name: string, fn: () => unknown): void;
  only(name: string, fn: () => unknown): void;
  skip(name: string, fn: () => unknown): void;
  each(
    cases: readonly unknown[],
  ): (name: string, fn: (...args: unknown[]) => unknown) => void;
}

export type HookFunction = (fn: () => unknown, timeout?: number) => void;

export interface AssertFunction {
  (value: unknown, message?: string | Error): void;
  ok(value: unknown, message?: string | Error): void;
  equal(actual: unknown, expected: unknown, message?: string | Error): void;
  notEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  strictEqual(
    actual: unknown,
    expected: unknown,
    message?: string | Error,
  ): void;
  notStrictEqual(
    actual: unknown,
    expected: unknown,
    message?: string | Error,
  ): void;
  deepEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  notDeepEqual(
    actual: unknown,
    expected: unknown,
    message?: string | Error,
  ): void;
  throws(fn: () => unknown, error?: unknown, message?: string): void;
  doesNotThrow(fn: () => unknown, message?: string): void;
  rejects(
    fn: () => Promise<unknown>,
    error?: unknown,
    message?: string,
  ): Promise<void>;
  match(value: string, regexp: RegExp, message?: string): void;
}

export interface MockFunction<
  TArgs extends unknown[] = unknown[],
  TReturn = unknown,
> {
  (...args: TArgs): TReturn;
  mock: {
    calls: TArgs[];
    results: { type: "return" | "throw"; value: unknown }[];
  };
  mockImplementation(fn: (...args: TArgs) => TReturn): this;
  mockImplementationOnce(fn: (...args: TArgs) => TReturn): this;
  mockReturnValue(value: TReturn): this;
  mockReturnValueOnce(value: TReturn): this;
  mockResolvedValue(value: Awaited<TReturn>): this;
  mockResolvedValueOnce(value: Awaited<TReturn>): this;
  mockRejectedValue(value: unknown): this;
  mockRejectedValueOnce(value: unknown): this;
  mockClear(): this;
  mockReset(): this;
  mockRestore(): this;
}

export interface ViApi {
  fn<TArgs extends unknown[] = unknown[], TReturn = unknown>(
    implementation?: (...args: TArgs) => TReturn,
  ): MockFunction<TArgs, TReturn>;
  spyOn(object: object, method: string): MockFunction;
  mock(module: string, factory?: () => unknown): void;
  unmock(module: string): void;
  doMock(module: string, factory?: () => unknown): void;
  clearAllMocks(): void;
  resetAllMocks(): void;
  restoreAllMocks(): void;
  useFakeTimers(...args: unknown[]): void;
  useRealTimers(): void;
  advanceTimersByTime(ms: number): void;
  runAllTimers(): void;
  waitFor<T>(
    callback: () => T | Promise<T>,
    options?: { timeout?: number; interval?: number },
  ): Promise<T>;
  stubGlobal(name: string, value: unknown): void;
  unstubAllGlobals(): void;
  stubEnv(name: string, value: string): void;
  unstubAllEnvs(): void;
  importActual<T = unknown>(path: string): Promise<T>;
  importMock<T = unknown>(path: string): Promise<T>;
}

type TestRunnerGlobal = unknown;
const getGlobal = (name: string): TestRunnerGlobal =>
  (globalThis as Record<string, unknown>)[name] ?? bunTest?.[name];

function createUniversalProxy(name: string): unknown {
  return new Proxy(
    function (this: unknown, ...args: unknown[]) {
      const g = getGlobal(name);
      if (typeof g === "function") {
        return Reflect.apply(g, this, args) as unknown;
      }
      throw new Error(
        `Testing function '${name}' is not available in the current environment. Ensure tests are executed with a supported runner (e.g. 'funkscript test', Vitest, or Bun).`,
      );
    },
    {
      get(_target, prop, receiver) {
        const g = getGlobal(name);
        if (
          g !== null &&
          g !== undefined &&
          typeof g === "object" &&
          prop in g
        ) {
          const val: unknown = Reflect.get(g, prop, receiver);
          return typeof val === "function"
            ? (val as (...args: unknown[]) => unknown).bind(g)
            : val;
        }
        return undefined;
      },
    },
  );
}

function resolveGlobal<T>(name: string): T {
  return (getGlobal(name) ?? createUniversalProxy(name)) as T;
}

export const describe = resolveGlobal<DescribeFunction>("describe");
export const it = resolveGlobal<TestFunction>("it");
export const test = resolveGlobal<TestFunction>("test");
export const expect = resolveGlobal<ExpectFunction>("expect");
export const assert = resolveGlobal<AssertFunction>("assert");
export const beforeAll = resolveGlobal<HookFunction>("beforeAll");
export const beforeEach = resolveGlobal<HookFunction>("beforeEach");
export const afterAll = resolveGlobal<HookFunction>("afterAll");
export const afterEach = resolveGlobal<HookFunction>("afterEach");
export const vi = resolveGlobal<ViApi>("vi");

export default {
  describe,
  it,
  test,
  expect,
  assert,
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  vi,
};
