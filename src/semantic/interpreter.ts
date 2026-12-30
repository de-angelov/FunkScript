import {
  type BlockStatement,
  type EffectBlockExpression,
  type Expression,
  type FunctionBody,
  type FunctionExpression,
  type MatchArm,
  type Pattern,
  type Program,
  type Statement,
} from "../ast/types.js";

export type CoreValue =
  | number
  | string
  | boolean
  | undefined
  | CoreValue[]
  | { readonly [key: string]: CoreValue }
  | CoreFunction
  | CoreEffect
  | CoreService
  | CoreLayer;

export interface CoreFunction {
  readonly _kind: "CoreFunction";
  readonly call: (args: CoreValue[]) => CoreValue;
}

export interface CoreEffect {
  readonly _kind: "CoreEffect";
  readonly run: (services?: Map<string, Record<string, CoreValue>>) => CoreExit;
}

export interface CoreService {
  readonly _kind: "CoreService";
  readonly name: string;
}

export interface CoreLayer {
  readonly _kind: "CoreLayer";
  readonly service: string;
  readonly build: (
    services: Map<string, Record<string, CoreValue>>,
  ) => CoreExit;
}

export type CoreExit =
  | { readonly ok: true; readonly value: CoreValue }
  | { readonly ok: false; readonly error: CoreValue };

export class InterpreterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InterpreterError";
  }
}

function stringifyValue(val: CoreValue): string {
  if (
    typeof val === "string" ||
    typeof val === "number" ||
    typeof val === "boolean"
  ) {
    return String(val);
  }
  if (val === undefined) return "undefined";
  return JSON.stringify(val);
}

class TailCallSignal extends Error {
  constructor(
    public readonly fnName: string,
    public readonly args: CoreValue[],
  ) {
    super("TailCallSignal");
  }
}

class EarlyReturnSignal extends Error {
  constructor(public readonly value: CoreValue) {
    super("EarlyReturnSignal");
  }
}

type Env = Map<string, CoreValue>;

function childEnv(parent: Env): Env {
  return new Map(parent);
}

function isRecord(
  val: CoreValue,
): val is { readonly [key: string]: CoreValue } {
  return (
    typeof val === "object" &&
    val !== null &&
    !Array.isArray(val) &&
    !("_kind" in val)
  );
}

function deepEqual(a: CoreValue, b: CoreValue): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    return (
      keysA.length === keysB.length &&
      keysA.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]))
    );
  }
  return false;
}

function makeCoreFn(call: (args: CoreValue[]) => CoreValue): CoreFunction {
  return { _kind: "CoreFunction", call };
}

function makeEffect(
  run: (services: Map<string, Record<string, CoreValue>>) => CoreExit,
): CoreEffect {
  return {
    _kind: "CoreEffect",
    run: (services = new Map()) => run(services),
  };
}

const OPTION_NONE: CoreValue = { _tag: "None" };

function createBuiltinEnv(): Env {
  const env: Env = new Map();

  const optionModule: { [key: string]: CoreValue } = {
    some: makeCoreFn(([value]) => ({ _tag: "Some", value })),
    none: makeCoreFn(() => OPTION_NONE),
    map: makeCoreFn(([fnOrOpt, maybeFn]) => {
      if (maybeFn !== undefined) {
        const opt = fnOrOpt as { _tag: string; value?: CoreValue };
        const fn = maybeFn as CoreFunction;
        return opt._tag === "Some"
          ? { _tag: "Some", value: fn.call([opt.value]) }
          : OPTION_NONE;
      }
      const fn = fnOrOpt as CoreFunction;
      return makeCoreFn(([optVal]) => {
        const opt = optVal as { _tag: string; value?: CoreValue };
        return opt._tag === "Some"
          ? { _tag: "Some", value: fn.call([opt.value]) }
          : OPTION_NONE;
      });
    }),
    flatMap: makeCoreFn(([fnOrOpt, maybeFn]) => {
      if (maybeFn !== undefined) {
        const opt = fnOrOpt as { _tag: string; value?: CoreValue };
        const fn = maybeFn as CoreFunction;
        return opt._tag === "Some" ? fn.call([opt.value]) : OPTION_NONE;
      }
      const fn = fnOrOpt as CoreFunction;
      return makeCoreFn(([optVal]) => {
        const opt = optVal as { _tag: string; value?: CoreValue };
        return opt._tag === "Some" ? fn.call([opt.value]) : OPTION_NONE;
      });
    }),
    getOrElse: makeCoreFn(([fnOrOpt, maybeFn]) => {
      if (maybeFn !== undefined) {
        const opt = fnOrOpt as { _tag: string; value?: CoreValue };
        const fallback = maybeFn as CoreFunction;
        return opt._tag === "Some" ? opt.value : fallback.call([]);
      }
      const fallback = fnOrOpt as CoreFunction;
      return makeCoreFn(([optVal]) => {
        const opt = optVal as { _tag: string; value?: CoreValue };
        return opt._tag === "Some" ? opt.value : fallback.call([]);
      });
    }),
  };

  const effectModule: { [key: string]: CoreValue } = {
    succeed: makeCoreFn(([value]) => makeEffect(() => ({ ok: true, value }))),
    fail: makeCoreFn(([error]) => makeEffect(() => ({ ok: false, error }))),
    void: makeEffect(() => ({ ok: true, value: undefined })),
    sync: makeCoreFn(([fn]) =>
      makeEffect(() => ({
        ok: true,
        value: (fn as CoreFunction).call([]),
      })),
    ),
    map: makeCoreFn(([fnOrEff, maybeFn]) => {
      if (maybeFn !== undefined) {
        const eff = fnOrEff as CoreEffect;
        const fn = maybeFn as CoreFunction;
        return makeEffect((services) => {
          const res = eff.run(services);
          return res.ok ? { ok: true, value: fn.call([res.value]) } : res;
        });
      }
      const fn = fnOrEff as CoreFunction;
      return makeCoreFn(([eff]) =>
        makeEffect((services) => {
          const res = (eff as CoreEffect).run(services);
          return res.ok ? { ok: true, value: fn.call([res.value]) } : res;
        }),
      );
    }),
    flatMap: makeCoreFn(([fnOrEff, maybeFn]) => {
      if (maybeFn !== undefined) {
        const eff = fnOrEff as CoreEffect;
        const fn = maybeFn as CoreFunction;
        return makeEffect((services) => {
          const res = eff.run(services);
          if (!res.ok) return res;
          return (fn.call([res.value]) as CoreEffect).run(services);
        });
      }
      const fn = fnOrEff as CoreFunction;
      return makeCoreFn(([eff]) =>
        makeEffect((services) => {
          const res = (eff as CoreEffect).run(services);
          if (!res.ok) return res;
          return (fn.call([res.value]) as CoreEffect).run(services);
        }),
      );
    }),
    provide: makeCoreFn(([layerOrEff, maybeLayer]) => {
      if (maybeLayer !== undefined) {
        const eff = layerOrEff as CoreEffect;
        const layer = maybeLayer as CoreLayer;
        return makeEffect((services) => {
          const built = layer.build(services);
          if (!built.ok) return built;
          const next = new Map(services);
          next.set(layer.service, built.value as Record<string, CoreValue>);
          return eff.run(next);
        });
      }
      const layer = layerOrEff as CoreLayer;
      return makeCoreFn(([eff]) =>
        makeEffect((services) => {
          const built = layer.build(services);
          if (!built.ok) return built;
          const next = new Map(services);
          next.set(layer.service, built.value as Record<string, CoreValue>);
          return (eff as CoreEffect).run(next);
        }),
      );
    }),
  };

  const arrayModule: { [key: string]: CoreValue } = {
    map: makeCoreFn(([fnOrArr, maybeFn]) => {
      if (maybeFn !== undefined) {
        const fn = maybeFn as CoreFunction;
        return (fnOrArr as CoreValue[]).map((item, idx) =>
          fn.call([item, idx]),
        );
      }
      const fn = fnOrArr as CoreFunction;
      return makeCoreFn(([arr]) =>
        (arr as CoreValue[]).map((item, idx) => fn.call([item, idx])),
      );
    }),
    filter: makeCoreFn(([fnOrArr, maybeFn]) => {
      if (maybeFn !== undefined) {
        const fn = maybeFn as CoreFunction;
        return (fnOrArr as CoreValue[]).filter((item, idx) =>
          Boolean(fn.call([item, idx])),
        );
      }
      const fn = fnOrArr as CoreFunction;
      return makeCoreFn(([arr]) =>
        (arr as CoreValue[]).filter((item, idx) =>
          Boolean(fn.call([item, idx])),
        ),
      );
    }),
    dedupe: makeCoreFn(([arr]) => {
      const out: CoreValue[] = [];
      for (const item of arr as CoreValue[]) {
        if (!out.some((existing) => deepEqual(existing, item))) {
          out.push(item);
        }
      }
      return out;
    }),
    join: makeCoreFn(([sepOrArr, maybeSep]) => {
      if (maybeSep !== undefined) {
        return (sepOrArr as CoreValue[])
          .map(stringifyValue)
          .join(stringifyValue(maybeSep));
      }
      return makeCoreFn(([arr]) =>
        (arr as CoreValue[]).map(stringifyValue).join(stringifyValue(sepOrArr)),
      );
    }),
  };

  const stringModule: { [key: string]: CoreValue } = {
    trim: makeCoreFn(([s]) => stringifyValue(s).trim()),
    toLowerCase: makeCoreFn(([s]) => stringifyValue(s).toLowerCase()),
    toUpperCase: makeCoreFn(([s]) => stringifyValue(s).toUpperCase()),
  };

  env.set("Option", optionModule);
  env.set("Effect", effectModule);
  env.set("Array", arrayModule);
  env.set("String", stringModule);
  env.set("Some", optionModule.some);
  env.set("None", OPTION_NONE);
  return env;
}

const BARE_COMPANIONS: Readonly<Record<string, [string, string]>> = {
  map: ["Array", "map"],
  filter: ["Array", "filter"],
  dedupe: ["Array", "dedupe"],
  join: ["Array", "join"],
  trim: ["String", "trim"],
  toLowerCase: ["String", "toLowerCase"],
  toUpperCase: ["String", "toUpperCase"],
  getOrElse: ["Option", "getOrElse"],
  provide: ["Effect", "provide"],
};

function bindPattern(pattern: Pattern, value: CoreValue, env: Env): boolean {
  switch (pattern.kind) {
    case "WildcardPattern":
      return true;
    case "LiteralPattern":
      return deepEqual(evalExpression(pattern.literal, env), value);
    case "VariablePattern":
      env.set(pattern.name.name, value);
      return true;
    case "OrPattern":
      return pattern.patterns.some((sub) => {
        const probe = childEnv(env);
        if (!bindPattern(sub, value, probe)) return false;
        for (const [k, v] of probe) env.set(k, v);
        return true;
      });
    case "ConstructorPattern": {
      const ctor = pattern.constructorName.name;
      if (ctor === "None") {
        return isRecord(value) && value._tag === "None";
      }
      if (ctor === "Some") {
        if (!isRecord(value) || value._tag !== "Some") return false;
        return pattern.args.length === 0
          ? true
          : bindPattern(pattern.args[0], value.value, env);
      }
      if (!isRecord(value) || value._tag !== ctor) return false;
      if (pattern.args.length === 0) return true;
      if (
        pattern.args.length === 1 &&
        pattern.args[0].kind === "RecordPattern"
      ) {
        return bindPattern(pattern.args[0], value, env);
      }
      if (value._isError === true && pattern.args.length === 1) {
        return bindPattern(pattern.args[0], value, env);
      }
      const fieldKeys = Object.keys(value).filter(
        (k) => k !== "_tag" && k !== "_isError",
      );
      if (pattern.args.length === 1 && fieldKeys.length === 1) {
        return bindPattern(pattern.args[0], value[fieldKeys[0]], env);
      }
      return pattern.args.every(
        (arg, i) =>
          i < fieldKeys.length && bindPattern(arg, value[fieldKeys[i]], env),
      );
    }
    case "RecordPattern": {
      if (!isRecord(value)) return false;
      for (const field of pattern.fields) {
        const propVal = value[field.key.name];
        if (field.pattern) {
          if (!bindPattern(field.pattern, propVal, env)) return false;
        } else {
          env.set(field.key.name, propVal);
        }
      }
      return true;
    }
    case "ArrayPattern": {
      if (!Array.isArray(value)) return false;
      const restIndex = pattern.elements.findIndex(
        (el) => el.kind === "RestPattern",
      );
      if (restIndex === -1) {
        return (
          value.length === pattern.elements.length &&
          pattern.elements.every((el, i) => bindPattern(el, value[i], env))
        );
      }
      if (value.length < restIndex) return false;
      for (let i = 0; i < restIndex; i++) {
        if (!bindPattern(pattern.elements[i], value[i], env)) return false;
      }
      const restPat = pattern.elements[restIndex];
      if (restPat.kind === "RestPattern") {
        return bindPattern(restPat.argument, value.slice(restIndex), env);
      }
      return false;
    }
    default:
      return false;
  }
}

function assignTarget(
  target: Pattern | { kind: string; name: string },
  value: CoreValue,
  env: Env,
): void {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier") {
    env.set((target as { name: string }).name, value);
  } else {
    bindPattern(target as Pattern, value, env);
  }
}

function evalFunction(
  expr: FunctionExpression,
  closureEnv: Env,
  selfName?: string,
  isTailrec = false,
): CoreFunction {
  return makeCoreFn((args) => {
    let currentArgs = args;
    while (true) {
      const fnEnv = childEnv(closureEnv);
      if (selfName) {
        fnEnv.set(
          selfName,
          makeCoreFn((tailArgs) => {
            if (isTailrec) {
              throw new TailCallSignal(selfName, tailArgs);
            }
            return evalFunction(expr, closureEnv, selfName, false).call(
              tailArgs,
            );
          }),
        );
      }
      for (let i = 0; i < expr.params.length; i++) {
        const param = expr.params[i];
        const argVal =
          i < currentArgs.length && currentArgs[i] !== undefined
            ? currentArgs[i]
            : param.defaultValue
              ? evalExpression(param.defaultValue, fnEnv)
              : undefined;
        assignTarget(param.name, argVal, fnEnv);
      }
      try {
        return evalFunctionBody(expr.body, fnEnv);
      } catch (signal) {
        if (
          signal instanceof TailCallSignal &&
          isTailrec &&
          signal.fnName === selfName
        ) {
          currentArgs = signal.args;
          continue;
        }
        if (signal instanceof EarlyReturnSignal) {
          return signal.value;
        }
        throw signal;
      }
    }
  });
}

function evalFunctionBody(body: FunctionBody, env: Env): CoreValue {
  return body.kind === "BlockStatement"
    ? evalBlock(body, env)
    : evalExpression(body, env);
}

function evalBlock(block: BlockStatement, parentEnv: Env): CoreValue {
  const env = childEnv(parentEnv);
  for (const stmt of block.statements) {
    evalStatement(stmt, env);
  }
  return block.finalExpression
    ? evalExpression(block.finalExpression, env)
    : undefined;
}

function evalStatement(stmt: Statement, env: Env): void {
  switch (stmt.kind) {
    case "BindingDeclaration": {
      const name =
        stmt.id.kind === "Identifier" || stmt.id.kind === "UpperIdentifier"
          ? stmt.id.name
          : undefined;
      const val =
        stmt.init.kind === "FunctionExpression"
          ? evalFunction(stmt.init, env, name, Boolean(stmt.init.isTailrec))
          : evalExpression(stmt.init, env);
      assignTarget(stmt.id, val, env);
      break;
    }
    case "AssignmentStatement": {
      const value = evalExpression(stmt.value, env);
      if (stmt.target.kind === "Identifier") {
        env.set(stmt.target.name, value);
      } else if (stmt.target.kind === "DotPathExpression") {
        const rootName = stmt.target.path[0]?.name;
        const rootObj = rootName
          ? (env.get(rootName) as Record<string, CoreValue> | undefined)
          : undefined;
        if (rootName && rootObj && isRecord(rootObj)) {
          let curr: Record<string, CoreValue> = rootObj;
          for (let i = 1; i < stmt.target.path.length - 1; i++) {
            const key = stmt.target.path[i].name;
            const next = isRecord(curr[key])
              ? { ...(curr[key] as Record<string, CoreValue>) }
              : {};
            curr[key] = next;
            curr = next;
          }
          const leafKey = stmt.target.path[stmt.target.path.length - 1].name;
          curr[leafKey] = value;
        }
      } else if (stmt.target.kind === "IndexExpression") {
        const targetObj = evalExpression(stmt.target.object, env);
        const idx = evalExpression(stmt.target.index, env);
        if (Array.isArray(targetObj) && typeof idx === "number") {
          targetObj[idx] = value;
        } else if (isRecord(targetObj) && typeof idx === "string") {
          (targetObj as Record<string, CoreValue>)[idx] = value;
        }
      }
      break;
    }
    case "ExpressionStatement":
      evalExpression(stmt.expression, env);
      break;
    case "WhenStatement":
      if (evalExpression(stmt.condition, env)) {
        const retVal =
          stmt.consequent.kind === "BlockStatement"
            ? evalBlock(stmt.consequent, env)
            : evalExpression(stmt.consequent, env);
        throw new EarlyReturnSignal(retVal);
      }
      break;
    default:
      break;
  }
}

function evalEffectBlock(
  expr: EffectBlockExpression,
  parentEnv: Env,
): CoreEffect {
  return makeEffect((services) => {
    const env = childEnv(parentEnv);
    for (const stmt of expr.body) {
      if (stmt.kind === "EffectBindStatement") {
        if (
          stmt.effect.kind === "UpperIdentifier" &&
          isCoreService(env.get(stmt.effect.name))
        ) {
          const impl = services.get(stmt.effect.name);
          if (!impl) {
            throw new InterpreterError(
              `Missing service implementation for ${stmt.effect.name}`,
            );
          }
          assignTarget(stmt.id, impl, env);
          continue;
        }
        const eff = evalExpression(stmt.effect, env) as CoreEffect;
        const res = eff.run(services);
        if (!res.ok) return res;
        assignTarget(stmt.id, res.value, env);
      } else if (stmt.kind === "EffectDiscardStatement") {
        const eff = evalExpression(stmt.effect, env) as CoreEffect;
        const res = eff.run(services);
        if (!res.ok) return res;
      } else if (stmt.kind === "BindingDeclaration") {
        evalStatement(stmt, env);
      } else if (stmt.kind === "AssignmentStatement") {
        evalStatement(stmt, env);
      } else if (stmt.kind === "EffectControlFlowStatement") {
        const inner = evalExpression(stmt.statement, env);
        if (isCoreEffect(inner)) {
          const res = inner.run(services);
          if (!res.ok) return res;
        }
      } else if (stmt.kind === "WhenStatement") {
        if (evalExpression(stmt.condition, env)) {
          const retVal =
            stmt.consequent.kind === "BlockStatement"
              ? evalBlock(stmt.consequent, env)
              : evalExpression(stmt.consequent, env);
          if (isCoreEffect(retVal)) {
            return retVal.run(services);
          }
          return { ok: true, value: retVal };
        }
      }
    }
    return {
      ok: true,
      value: evalExpression(expr.finalExpression, env),
    };
  });
}

function evalMatchArms(
  arms: readonly MatchArm[],
  scrutinee: CoreValue,
  hasScrutinee: boolean,
  parentEnv: Env,
): CoreValue {
  for (const arm of arms) {
    const armEnv = childEnv(parentEnv);
    if (hasScrutinee && !bindPattern(arm.pattern, scrutinee, armEnv)) {
      continue;
    }
    if (arm.guard && !evalExpression(arm.guard, armEnv)) {
      continue;
    }
    return evalFunctionBody(arm.body, armEnv);
  }
  throw new InterpreterError("Non-exhaustive match in reference interpreter");
}

function evalPipelineStage(
  leftVal: CoreValue,
  right: Expression,
  env: Env,
): CoreValue {
  if (right.kind === "MatchExpression" && right.isCatch) {
    const eff = leftVal as CoreEffect;
    return makeEffect((services) => {
      const res = eff.run(services);
      if (res.ok) return res;
      for (const arm of right.arms) {
        const armEnv = childEnv(env);
        if (!bindPattern(arm.pattern, res.error, armEnv)) continue;
        if (arm.guard && !evalExpression(arm.guard, armEnv)) continue;
        const recovered = evalFunctionBody(arm.body, armEnv) as CoreEffect;
        return recovered.run(services);
      }
      return res;
    });
  }
  if (right.kind === "MutBlockExpression") {
    const draft = isRecord(leftVal)
      ? { ...leftVal }
      : Array.isArray(leftVal)
        ? [...leftVal]
        : leftVal;
    const mutEnv = childEnv(env);
    mutEnv.set(right.draftParam.name, draft);
    evalFunctionBody(right.body, mutEnv);
    return mutEnv.get(right.draftParam.name);
  }
  if (right.kind === "Identifier") {
    const bound = env.get(right.name);
    if (bound && (bound as CoreFunction)._kind === "CoreFunction") {
      return (bound as CoreFunction).call([leftVal]);
    }
    const bare = BARE_COMPANIONS[right.name];
    if (bare) {
      const mod = env.get(bare[0]) as Record<string, CoreFunction>;
      const fn = mod[bare[1]];
      if (fn) return fn.call([leftVal]);
    }
  }
  if (right.kind === "CallExpression") {
    if (right.args.some((arg) => arg.kind === "Placeholder")) {
      const callee = evalExpression(right.callee, env) as CoreFunction;
      const args = right.args.map((arg) =>
        arg.kind === "Placeholder" ? leftVal : evalExpression(arg, env),
      );
      return callee.call(args);
    }
    if (right.callee.kind === "Identifier") {
      const name = right.callee.name;
      if (!env.has(name)) {
        const args = right.args.map((arg) => evalExpression(arg, env));
        if (
          isRecord(leftVal) &&
          leftVal._tag &&
          (name === "map" || name === "getOrElse" || name === "flatMap")
        ) {
          const optMod = env.get("Option") as Record<string, CoreFunction>;
          return optMod[name].call([leftVal, ...args]);
        }
        const bare = BARE_COMPANIONS[name];
        if (bare) {
          const mod = env.get(bare[0]) as Record<string, CoreFunction>;
          const stageFn = mod[bare[1]].call(args) as CoreFunction;
          return stageFn.call([leftVal]);
        }
      }
    }
  }
  const stageFn = evalExpression(right, env) as CoreFunction;
  return stageFn.call([leftVal]);
}

function evalExpression(expr: Expression, env: Env): CoreValue {
  switch (expr.kind) {
    case "NumberLiteral":
    case "BooleanLiteral":
      return expr.value;
    case "StringLiteral":
    case "TemplateLiteral":
      return expr.parts
        .map((part) =>
          part.kind === "StringRawPart"
            ? part.value
            : stringifyValue(evalExpression(part.expression, env)),
        )
        .join("");
    case "Identifier":
    case "UpperIdentifier":
      return env.get(expr.name);
    case "ArrayExpression": {
      const out: CoreValue[] = [];
      for (const el of expr.elements) {
        if (el.kind === "SpreadElement") {
          const inner = evalExpression(el.argument, env);
          if (Array.isArray(inner)) out.push(...inner);
        } else {
          out.push(evalExpression(el, env));
        }
      }
      return out;
    }
    case "RecordExpression": {
      const out: Record<string, CoreValue> = {};
      for (const entry of expr.entries) {
        if (entry.kind === "SpreadEntry") {
          const inner = evalExpression(entry.argument, env);
          if (isRecord(inner)) Object.assign(out, inner);
        } else if (entry.kind === "FieldEntry") {
          out[entry.key.name] = evalExpression(entry.value, env);
        } else if (entry.kind === "ShorthandEntry") {
          out[entry.key.name] = env.get(entry.key.name);
        } else if (entry.kind === "DotPathEntry") {
          let curr = out;
          for (let i = 0; i < entry.path.length - 1; i++) {
            const key = entry.path[i].name;
            const next = isRecord(curr[key])
              ? { ...(curr[key] as Record<string, CoreValue>) }
              : {};
            curr[key] = next;
            curr = next;
          }
          const leaf = entry.path[entry.path.length - 1]?.name;
          if (leaf) curr[leaf] = evalExpression(entry.value, env);
        }
      }
      return out;
    }
    case "MemberExpression": {
      const obj = evalExpression(expr.object, env);
      if (isCoreService(obj)) {
        const serviceName = obj.name;
        const methodName = expr.property.name;
        return makeCoreFn((args) =>
          makeEffect((services) => {
            const impl = services.get(serviceName);
            if (!impl) {
              throw new InterpreterError(
                `Missing service implementation for ${serviceName}`,
              );
            }
            const method = impl[methodName];
            if (!isCoreFunction(method)) {
              throw new InterpreterError(
                `Method ${methodName} not found on ${serviceName}`,
              );
            }
            const res = method.call(args);
            return isCoreEffect(res)
              ? res.run(services)
              : { ok: true, value: res };
          }),
        );
      }
      if (
        (Array.isArray(obj) || typeof obj === "string") &&
        expr.property.name === "length"
      ) {
        return obj.length;
      }
      return isRecord(obj) ? obj[expr.property.name] : undefined;
    }
    case "IndexExpression": {
      const obj = evalExpression(expr.object, env);
      const idx = evalExpression(expr.index, env);
      if (Array.isArray(obj) && typeof idx === "number") {
        return idx >= 0 && idx < obj.length
          ? { _tag: "Some", value: obj[idx] }
          : OPTION_NONE;
      }
      if (isRecord(obj) && typeof idx === "string") {
        return Object.hasOwn(obj, idx)
          ? { _tag: "Some", value: obj[idx] }
          : OPTION_NONE;
      }
      return OPTION_NONE;
    }
    case "UnaryExpression": {
      const v = evalExpression(expr.argument, env);
      return expr.operator === "not" ? !v : -(v as number);
    }
    case "BinaryExpression": {
      if (expr.operator === "and") {
        return Boolean(
          evalExpression(expr.left, env) && evalExpression(expr.right, env),
        );
      }
      if (expr.operator === "or") {
        return Boolean(
          evalExpression(expr.left, env) || evalExpression(expr.right, env),
        );
      }
      const l = evalExpression(expr.left, env);
      const r = evalExpression(expr.right, env);
      switch (expr.operator) {
        case "+":
          return typeof l === "string" || typeof r === "string"
            ? `${stringifyValue(l)}${stringifyValue(r)}`
            : (l as number) + (r as number);
        case "-":
          return (l as number) - (r as number);
        case "*":
          return (l as number) * (r as number);
        case "/":
          return (l as number) / (r as number);
        case "%":
          return (l as number) % (r as number);
        case "**":
          return (l as number) ** (r as number);
        case "<":
          return (l as number) < (r as number);
        case "<=":
          return (l as number) <= (r as number);
        case ">":
          return (l as number) > (r as number);
        case ">=":
          return (l as number) >= (r as number);
        case "#=":
          return deepEqual(l, r);
        case "#!":
          return !deepEqual(l, r);
        case "@=":
          return Object.is(l, r);
        case "@!":
          return !Object.is(l, r);
        default:
          throw new InterpreterError(
            `Unsupported binary operator: ${String(expr.operator)}`,
          );
      }
    }
    case "FunctionExpression":
      return evalFunction(expr, env);
    case "CallExpression": {
      const callee = evalExpression(expr.callee, env) as CoreFunction;
      const args = expr.args.map((arg) => evalExpression(arg, env));
      return callee.call(args);
    }
    case "PipelineExpression": {
      const leftVal = expr.deferred
        ? makeCoreFn(() => evalExpression(expr.left, env))
        : evalExpression(expr.left, env);
      return evalPipelineStage(leftVal, expr.right, env);
    }
    case "ServiceLayerExpression": {
      const serviceName =
        expr.service.kind === "MemberExpression"
          ? expr.service.property.name
          : expr.service.name;
      return {
        _kind: "CoreLayer",
        service: serviceName,
        build: (services) => {
          if (expr.implementation.kind === "EffectBlockExpression") {
            return evalEffectBlock(expr.implementation, env).run(services);
          }
          return {
            ok: true,
            value: evalExpression(expr.implementation, env),
          };
        },
      };
    }
    case "MatchExpression": {
      const scrutinee = expr.scrutinee
        ? evalExpression(expr.scrutinee, env)
        : undefined;
      return evalMatchArms(expr.arms, scrutinee, Boolean(expr.scrutinee), env);
    }
    case "EffectBlockExpression":
      return evalEffectBlock(expr, env);
    default:
      throw new InterpreterError(
        `Unsupported expression kind in core interpreter: ${expr.kind}`,
      );
  }
}

/**
 * Evaluate a parsed FunkScript core program and return its top-level module
 * environment.
 */
export function evaluateCoreProgram(
  program: Program,
): ReadonlyMap<string, CoreValue> {
  const env = createBuiltinEnv();

  for (const item of program.body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "ImportDeclaration") {
      for (const spec of decl.specifiers) {
        if (decl.isTypeOnly || spec.isTypeOnly) continue;
        const target = env.get(spec.imported.name);
        if (target !== undefined) {
          env.set(spec.local.name, target);
        }
      }
      continue;
    }
    if (decl.kind === "SchemaDeclaration") {
      if (decl.body.kind === "TaggedUnionSchema") {
        for (const variant of decl.body.variants) {
          const fields = variant.fields ?? [];
          if (fields.length === 0) {
            env.set(variant.name.name, { _tag: variant.name.name });
          } else {
            env.set(
              variant.name.name,
              makeCoreFn((args) => {
                const record: Record<string, CoreValue> = {
                  _tag: variant.name.name,
                };
                if (
                  args.length === 1 &&
                  isRecord(args[0]) &&
                  fields.every((f) =>
                    Object.hasOwn(args[0] as object, f.name.name),
                  )
                ) {
                  Object.assign(record, args[0]);
                } else {
                  fields.forEach((f, i) => {
                    record[f.name.name] = args[i];
                  });
                }
                return record;
              }),
            );
          }
        }
      }
    } else if (decl.kind === "ServiceDeclaration") {
      env.set(decl.id.name, { _kind: "CoreService", name: decl.id.name });
    } else if (decl.kind === "ErrorDeclaration") {
      env.set(
        decl.id.name,
        makeCoreFn(([arg]) => ({
          _tag: decl.id.name,
          _isError: true,
          ...(isRecord(arg) ? arg : {}),
        })),
      );
    } else if (decl.kind === "BindingDeclaration") {
      const name =
        decl.id.kind === "Identifier" || decl.id.kind === "UpperIdentifier"
          ? decl.id.name
          : undefined;
      const val =
        decl.init.kind === "FunctionExpression"
          ? evalFunction(decl.init, env, name, Boolean(decl.init.isTailrec))
          : evalExpression(decl.init, env);
      assignTarget(decl.id, val, env);
    }
  }

  return env;
}

function isCoreFunction(val: CoreValue): val is CoreFunction {
  return (
    typeof val === "object" &&
    val !== null &&
    "_kind" in val &&
    val._kind === "CoreFunction"
  );
}

function isCoreEffect(val: CoreValue): val is CoreEffect {
  return (
    typeof val === "object" &&
    val !== null &&
    "_kind" in val &&
    val._kind === "CoreEffect"
  );
}

function isCoreService(val: CoreValue): val is CoreService {
  return (
    typeof val === "object" &&
    val !== null &&
    "_kind" in val &&
    val._kind === "CoreService"
  );
}

/** Run an exported core Effect or function and return its value. */
export function runCoreExport(
  program: Program,
  exportName: string,
  args: CoreValue[] = [],
): CoreValue {
  const env = evaluateCoreProgram(program);
  const entry = env.get(exportName);
  if (entry === undefined) {
    throw new InterpreterError(`Export '${exportName}' not found`);
  }
  const result = isCoreFunction(entry) ? entry.call(args) : entry;
  if (isCoreEffect(result)) {
    const exit = result.run();
    if (!exit.ok) {
      throw new InterpreterError(
        `Unhandled Effect error: ${JSON.stringify(exit.error)}`,
      );
    }
    return exit.value;
  }
  return result;
}
