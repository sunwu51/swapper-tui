import type { FunctionDefinition } from "./types.js"

const engineOptions = [
  { name: "Groovy", description: "Default. Script with target, args, ctx, mdc and proceed() for inner calls", value: "groovy" },
  { name: "ASM", description: "Java source, bytecode engine", value: "asm" },
  { name: "Javassist", description: "Java source, source-level transformer", value: "javassist" }
]

const booleanOptions = [
  { name: "true", description: "Enabled", value: "true" },
  { name: "false", description: "Disabled", value: "false" }
]

function classAndMethodChecker(value: string): boolean {
  return value.split("#").length === 2
}

function nonEmptyChecker(value: string): boolean {
  return value.trim().length > 0
}

function durationChecker(value: string): boolean {
  const duration = Number(value)
  return Number.isInteger(duration) && duration >= 1 && duration <= 3600
}

function maxHitChecker(value: string): boolean {
  if (value.trim() === "") return true
  const hits = Number(value)
  return Number.isInteger(hits) && hits >= 1 && hits <= 2147483647
}

function maxHitParam() {
  return { name: "MaxHit (empty: default 100)", inputType: "text" as const, checker: maxHitChecker, value: "" }
}

function optionalMaxHit(value: string): Record<string, number> {
  return value.trim() ? { maxHit: Number(value) } : {}
}

function classLoaderHashParam() {
  return { name: "ClassLoaderHash (optional)", inputType: "text" as const, checker: () => true, value: "" }
}

function optionalClassLoaderHash(value: string): Record<string, string> {
  const classLoaderHash = value.trim()
  return classLoaderHash ? { classLoaderHash } : {}
}

function engineToMode(value: string): number {
  if (value === "javassist") return 0
  return value === "asm" ? 1 : 2
}

function randomString(length: number): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
  let result = ""
  for (let index = 0; index < length; index += 1) {
    result += alphabet[Math.floor(Math.random() * alphabet.length)]
  }
  return result
}

function commonArgs(): Record<string, unknown> {
  return {
    logId: randomString(4)
  }
}

function compactArgs(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(args).filter(([, value]) => value !== undefined && value !== null && value !== "")
  )
}

function toolCall(name: string, args: Record<string, unknown>): string {
  args = compactArgs(args)
  const id = String(args.logId ?? randomString(4))
  return JSON.stringify({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: {
      name,
      arguments: args
    }
  })
}

function parseJsonArray(value: string): unknown[] {
  const parsed = JSON.parse(value || "[]")
  if (!Array.isArray(parsed)) throw new Error("Expected a JSON array")
  return parsed
}

function jsonArrayChecker(value: string): boolean {
  try { parseJsonArray(value); return true } catch { return false }
}

function parseParamTypes(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

function splitSignature(value: string): [string, string] {
  const [className = "", method = ""] = value.split("#")
  return [className, method]
}

export const menu: FunctionDefinition[] = [
  {
    name: "Watch",
    params: [
      { name: "ClassName#MethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      classLoaderHashParam(),
      { name: "MinCost", inputType: "text", checker: () => true, value: "0" },
      { name: "DepthForJson", inputType: "text", checker: () => true, value: "3" },
      { name: "Groovy (ctx, mdc)", inputType: "text", checker: () => true, value: "" },
      { name: "ScriptOnly", inputType: "select", checker: () => true, value: "false", options: booleanOptions },
      maxHitParam()
    ],
    toPayload: (params: string[]) => toolCall("watch", {
      ...commonArgs(),
      signature: params[0],
      ...optionalClassLoaderHash(params[1] ?? ""),
      minCost: Number.parseInt(params[2] || "0", 10) || 0,
      depthForJson: Number.parseInt(params[3] || "3", 10) || 3,
      groovy: params[4]?.trim() || undefined,
      scriptOnly: params[5] === "true" || undefined,
      ...optionalMaxHit(params[6] ?? "")
    })
  },
  {
    name: "OuterWatch",
    params: [
      { name: "ClassName#MethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      classLoaderHashParam(),
      { name: "InnerClassName#InnerMethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      { name: "IncludeNested", inputType: "select", checker: () => true, value: "true", options: booleanOptions },
      { name: "PrintLvt", inputType: "select", checker: () => true, value: "false", options: booleanOptions },
      { name: "DepthForJson", inputType: "text", checker: () => true, value: "3" },
      { name: "Groovy (ctx, mdc, locals with LVT)", inputType: "text", checker: () => true, value: "" },
      { name: "ScriptOnly", inputType: "select", checker: () => true, value: "false", options: booleanOptions },
      maxHitParam()
    ],
    toPayload: (params: string[]) => toolCall("outer_watch", {
      ...commonArgs(),
      signature: params[0],
      ...optionalClassLoaderHash(params[1] ?? ""),
      innerSignature: params[2],
      includeNested: params[3] !== "false",
      printLvt: params[4] === "true",
      depthForJson: Number.parseInt(params[5] || "3", 10) || 3,
      groovy: params[6]?.trim() || undefined,
      scriptOnly: params[7] === "true" || undefined,
      ...optionalMaxHit(params[8] ?? "")
    })
  },
  {
    name: "Trace",
    params: [
      { name: "ClassName#MethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      classLoaderHashParam(),
      { name: "MinCost", inputType: "text", checker: () => true, value: "0" },
      { name: "IgnoreSubMethodZeroCost", inputType: "select", checker: () => true, value: "true", options: booleanOptions },
      { name: "IncludeNested", inputType: "select", checker: () => true, value: "true", options: booleanOptions },
      maxHitParam()
    ],
    toPayload: (params: string[]) => toolCall("trace", {
      ...commonArgs(),
      signature: params[0],
      ...optionalClassLoaderHash(params[1] ?? ""),
      minCost: Number.parseInt(params[2] || "0", 10) || 0,
      ignoreZero: params[3] !== "false",
      includeNested: params[4] !== "false",
      ...optionalMaxHit(params[5] ?? "")
    })
  },
  {
    name: "LineWatch",
    params: [
      { name: "ClassName#MethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      classLoaderHashParam(),
      { name: "Source line", inputType: "text", checker: value => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535, value: "" },
      { name: "PrintFormat", inputType: "select", checker: () => true, value: "1", options: [
        { name: "toString", description: "Default", value: "1" },
        { name: "toJson", description: "Same JSON as Watch", value: "2" }
      ] },
      { name: "JSON depth (1-5)", inputType: "text", checker: value => /^[1-5]$/.test(value), value: "3" },
      { name: "Groovy (replaces output: locals, target, line, ctx, mdc)", inputType: "text", checker: () => true, value: "" },
      maxHitParam()
    ],
    toPayload: (params: string[]) => toolCall("line_watch", {
      ...commonArgs(),
      signature: params[0],
      ...optionalClassLoaderHash(params[1] ?? ""),
      line: Number(params[2]),
      printFormat: Number(params[3]),
      depthForJson: Number(params[4]),
      groovy: params[5]?.trim() || undefined,
      ...optionalMaxHit(params[6] ?? "")
    })
  },
  {
    name: "Monitor",
    params: [
      { name: "ClassName#MethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      classLoaderHashParam(),
      { name: "Duration (seconds, 1-3600)", inputType: "text", checker: durationChecker, value: "60" }
    ],
    toPayload: (params: string[]) => toolCall("monitor", {
      ...commonArgs(),
      signature: params[0],
      ...optionalClassLoaderHash(params[1] ?? ""),
      duration: Number(params[2])
    })
  },
  {
    name: "ChangeBody",
    params: [
      { name: "ClassName#MethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      classLoaderHashParam(),
      { name: "ParamTypes", inputType: "text", checker: () => true, value: "" },
      { name: "Engine", inputType: "select", checker: () => true, value: "groovy", options: engineOptions },
      { name: "Body", inputType: "textarea", checker: () => true, value: "" }
    ],
    toPayload: (params: string[]) => {
      const [className, method] = splitSignature(params[0])
      return toolCall("change_body", {
        ...commonArgs(),
        className,
        method,
        ...optionalClassLoaderHash(params[1] ?? ""),
        paramTypes: parseParamTypes(params[2]),
        body: params[4],
        mode: engineToMode(params[3])
      })
    }
  },
  {
    name: "ChangeResult",
    params: [
      { name: "ClassName#MethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      classLoaderHashParam(),
      { name: "ParamTypes", inputType: "text", checker: () => true, value: "" },
      { name: "InnerClassName#InnerMethodName", inputType: "text", checker: classAndMethodChecker, value: "" },
      { name: "Engine", inputType: "select", checker: () => true, value: "groovy", options: engineOptions },
      { name: "IncludeNested", inputType: "select", checker: () => true, value: "true", options: booleanOptions },
      { name: "Body", inputType: "textarea", checker: () => true, value: "" }
    ],
    toPayload: (params: string[]) => {
      const [className, method] = splitSignature(params[0])
      const [innerClassName, innerMethod] = splitSignature(params[3])
      return toolCall("change_result", {
        ...commonArgs(),
        className,
        method,
        ...optionalClassLoaderHash(params[1] ?? ""),
        paramTypes: parseParamTypes(params[2]),
        innerClassName,
        innerMethod,
        body: params[6],
        mode: engineToMode(params[4]),
        includeNested: params[5] !== "false"
      })
    }
  },
  {
    name: "Decompile",
    params: [
      { name: "ClassName", inputType: "text", checker: nonEmptyChecker, value: "" },
      classLoaderHashParam()
    ],
    toPayload: (params: string[]) => toolCall("decompile", {
      ...commonArgs(),
      className: params[0],
      ...optionalClassLoaderHash(params[1] ?? "")
    })
  },
  {
    name: "FindSubclasses",
    params: [
      { name: "ClassName", inputType: "text", checker: nonEmptyChecker, value: "" },
      classLoaderHashParam()
    ],
    toPayload: (params: string[]) => toolCall("find_subclasses", {
      ...commonArgs(),
      className: params[0],
      ...optionalClassLoaderHash(params[1] ?? "")
    })
  },
  {
    name: "Eval",
    params: [
      {
        name: "Body",
        inputType: "textarea",
        checker: nonEmptyChecker,
        value: "ctx.getBeanDefinitionNames().length"
      },
      classLoaderHashParam()
    ],
    toPayload: (params: string[]) => toolCall("eval", {
      ...commonArgs(),
      body: params[0],
      ...optionalClassLoaderHash(params[1] ?? "")
    })
  },
  {
    name: "Exec",
    params: [
      {
        name: "Body",
        inputType: "textarea",
        checker: () => true,
        value: `
    try {
      ApplicationContext ctx =
        (ApplicationContext) SpringUtils.getSpringBootApplicationContext();
      Global.info(Arrays.toString(ctx.getBeanDefinitionNames()));
    } catch (Exception e) {
      Global.error(e.toString(), e);
    }
`
      },
      classLoaderHashParam()
    ],
    toPayload: (params: string[]) => toolCall("exec", {
      ...commonArgs(),
      mode: 1,
      ...optionalClassLoaderHash(params[1] ?? ""),
      body: `package w;
import w.Global;
import w.util.SpringUtils;
import org.springframework.context.ApplicationContext;
import java.util.*;
public class Exec{
  public void exec() {${params[0] ?? ""}}
}`
    })
  },
  {
    name: "GroovyLibrary",
    params: [
      { name: "Action", inputType: "select", checker: nonEmptyChecker, value: "list",
        options: ["list","validate","run","publish","unload"].map(value => ({ name: value, description: value, value })) },
      classLoaderHashParam(),
      { name: "Namespace", inputType: "text", checker: () => true, value: "" },
      { name: "Source (validate/run/publish)", inputType: "textarea", checker: () => true, value: "" },
      { name: "Function (run)", inputType: "text", checker: () => true, value: "" },
      { name: "Arguments JSON (run)", inputType: "textarea", checker: jsonArrayChecker, value: "[]" }
    ],
    toPayload: (params: string[]) => toolCall("groovy_library", {
      ...commonArgs(), action: params[0], ...optionalClassLoaderHash(params[1] ?? ""),
      namespace: params[2], source: params[3],
      function: params[4], args: parseJsonArray(params[5])
    })
  },
  {
    name: "Reset",
    params: [],
    toPayload: () => toolCall("reset", { ...commonArgs() })
  }
]

export function buildInitialFormValues(actionIndex: number): string[] {
  return menu[actionIndex].params.map((param: FunctionDefinition["params"][number]) => param.value)
}

export function validateAction(actionIndex: number, values: string[]): boolean {
  return menu[actionIndex].params.every((param: FunctionDefinition["params"][number], index: number) => param.checker(values[index] ?? ""))
}

export function buildPayload(actionIndex: number, values: string[]): string {
  return menu[actionIndex].toPayload(values)
}
