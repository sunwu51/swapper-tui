import { describe, expect, test } from "bun:test"
import { buildInitialFormValues, buildPayload, menu, validateAction } from "./protocol.js"

function parseToolCall(actionIndex: number, values: string[]) {
  return JSON.parse(buildPayload(actionIndex, values)) as {
    jsonrpc: string
    id: string
    method: string
    params: {
      name: string
      arguments: Record<string, unknown>
    }
  }
}

function actionIndex(name: string): number {
  const index = menu.findIndex((item) => item.name === name)
  if (index < 0) {
    throw new Error(`missing action ${name}`)
  }
  return index
}

describe("protocol", () => {
  test("Kotlin plugin defaults to status and installs only on request", () => {
    const index = actionIndex("KotlinPlugin")
    expect(parseToolCall(index, buildInitialFormValues(index)).params.arguments).toEqual({ action: "status" })
    expect(parseToolCall(index, ["install"]).params).toMatchObject({ name: "kotlin_plugin", arguments: { action: "install" } })
  })

  test("buildInitialFormValues copies defaults", () => {
    expect(buildInitialFormValues(actionIndex("Watch"))).toEqual(["", "", "0", "3", "", "false", "", "groovy", ""])
    expect(buildInitialFormValues(actionIndex("Exec"))[0]).toContain("ApplicationContext")
    expect(buildInitialFormValues(actionIndex("ChangeBody"))[3]).toBe("groovy")
    expect(buildInitialFormValues(actionIndex("ChangeResult"))[4]).toBe("groovy")
  })

  test("validateAction enforces signature checks", () => {
    expect(validateAction(actionIndex("Watch"), ["com.demo.Service#run", "", "1", "3", "", "false"])).toBe(true)
    expect(validateAction(actionIndex("Watch"), ["com.demo.Service.run", "", "1", "3", "", ""])).toBe(false)
  })

  test("buildPayload serializes change body request", () => {
    const payload = parseToolCall(actionIndex("ChangeBody"), ["a.B#c", " 1fa1cab1 ", "java.lang.String, int", "javassist", "return 1;"])
    expect(payload.jsonrpc).toBe("2.0")
    expect(payload.method).toBe("tools/call")
    expect(payload.params.name).toBe("change_body")
    expect(payload.params.arguments.className).toBe("a.B")
    expect(payload.params.arguments.method).toBe("c")
    expect(payload.params.arguments.classLoaderHash).toBe("1fa1cab1")
    expect(payload.params.arguments.paramTypes).toEqual(["java.lang.String", "int"])
    expect(payload.params.arguments.body).toBe("return 1;")
    expect(payload.params.arguments.engine).toBe("javassist")
    expect(typeof payload.id).toBe("string")
    expect(payload.id).toBe(String(payload.params.arguments.logId))
  })

  test("Groovy changes preserve the script and use the groovy engine", () => {
    const body = parseToolCall(actionIndex("ChangeBody"), ["a.B#c", "", "int", "groovy", "return args[0]"])
    const result = parseToolCall(actionIndex("ChangeResult"), ["a.B#c", "", "", "*#run", "groovy", "false", "return proceed()"])
    expect(body.params.arguments).toMatchObject({ engine: "groovy", body: "return args[0]" })
    expect(result.params.arguments).toMatchObject({ engine: "groovy", body: "return proceed()", includeNested: false })
  })

  test("buildPayload serializes eval and decompile requests", () => {
    const decompilePayload = parseToolCall(actionIndex("Decompile"), ["demo.Service", "abc123"])
    expect(decompilePayload.params.name).toBe("decompile")
    expect(decompilePayload.params.arguments.className).toBe("demo.Service")
    expect(decompilePayload.params.arguments.classLoaderHash).toBe("abc123")

    const findPayload = parseToolCall(actionIndex("FindSubclasses"), ["demo.Parent"])
    expect(findPayload.params.name).toBe("find_subclasses")
    expect(findPayload.params.arguments.className).toBe("demo.Parent")

    const evalPayload = parseToolCall(actionIndex("Eval"), ["1 + 1", " eval-loader "])
    expect(evalPayload.params.name).toBe("eval")
    expect(evalPayload.params.arguments.body).toBe("1 + 1")
    expect(evalPayload.params.arguments.classLoaderHash).toBe("eval-loader")

    const execValues = buildInitialFormValues(actionIndex("Exec"))
    execValues[1] = "exec-loader"
    const execPayload = parseToolCall(actionIndex("Exec"), execValues)
    expect(execPayload.params.name).toBe("exec")
    expect(execPayload.params.arguments.classLoaderHash).toBe("exec-loader")
  })

  test("Kotlin Exec and watches use the engine and the correct source field", () => {
    for (const [name, source] of [["Exec", 0], ["Watch", 4], ["OuterWatch", 6], ["LineWatch", 5]] as const) {
      const index = actionIndex(name)
      const values = buildInitialFormValues(index)
      expect(values.at(-2)).toBe(name === "Exec" ? "janino" : "groovy")
      values[values.length - 2] = "kotlin"
      values[values.length - 1] = JSON.stringify({ tenant: "object tenant" })
      values[source] = name === "Exec" ? "fun exec() = 3" : "listOf(1,2).sum()"
      const args = parseToolCall(index, values).params.arguments
      expect(args.engine).toBe("kotlin")
      expect(args.libraries).toEqual({ tenant: "object tenant" })
      expect(menu[index].params.at(-1)?.checker('{"../bad":"object bad"}')).toBe(false)
      expect(args[name === "Exec" ? "body" : "script"]).toBe(values[source])
      expect(args).not.toHaveProperty("groovy")
    }
  })

  test("watch forms append Groovy options without shifting existing fields", () => {
    for (const name of ["Watch", "OuterWatch"]) {
      const index = actionIndex(name)
      const values = buildInitialFormValues(index)
      const groovyIndex = name === "Watch" ? 4 : 6
      values[groovyIndex] = "return args[0]"
      values[groovyIndex + 1] = "true"
      const args = parseToolCall(index, values).params.arguments
      expect(args.script).toBe("return args[0]")
      expect(args.scriptOnly).toBe(true)
      expect(args).not.toHaveProperty("libraryFields")
      expect(args).not.toHaveProperty("ognl")
      expect(args).not.toHaveProperty("variables")
    }
  })

  test("library draft run serializes arguments without field metadata", () => {
    const index = actionIndex("GroovyLibrary")
    const values = ["run", "abc", "helper", "def add(a,b){a+b}", "add", "[1,2]"]
    expect(validateAction(index, values)).toBe(true)
    const payload = parseToolCall(index, values)
    expect(payload.params.name).toBe("groovy_library")
    expect(payload.params.arguments).toMatchObject({action:"run",classLoaderHash:"abc",namespace:"helper",function:"add",args:[1,2]})
    expect(payload.params.arguments).not.toHaveProperty("fields")
    values[5] = "{}"
    expect(validateAction(index, values)).toBe(false)
  })

  test("buildPayload serializes async diagnostic tool options", () => {
    const watchPayload = parseToolCall(actionIndex("Watch"), ["a.B#c", "", "10", "4", "return target.name", "false"])
    expect(watchPayload.params.name).toBe("watch")
    expect(watchPayload.params.arguments.signature).toBe("a.B#c")
    expect(watchPayload.params.arguments.script).toBe("return target.name")
    expect(watchPayload.params.arguments.minCost).toBe(10)
    expect(watchPayload.params.arguments.depthForJson).toBe(4)

    const outerWatchPayload = parseToolCall(actionIndex("OuterWatch"), ["a.B#c", "", "*#run", "true", "true", "5", "", ""])
    expect(outerWatchPayload.params.name).toBe("outer_watch")
    expect(outerWatchPayload.params.arguments.innerSignature).toBe("*#run")
    expect(outerWatchPayload.params.arguments.includeNested).toBe(true)
    expect(outerWatchPayload.params.arguments.printLvt).toBe(true)
    expect(outerWatchPayload.params.arguments.depthForJson).toBe(5)

    const tracePayload = parseToolCall(actionIndex("Trace"), ["a.B#c", "", "0", "true", "true"])
    expect(tracePayload.params.name).toBe("trace")
    expect(tracePayload.params.arguments.ignoreZero).toBe(true)
    expect(tracePayload.params.arguments.includeNested).toBe(true)

    const monitorPayload = parseToolCall(actionIndex("Monitor"), ["a.B#c", "", "30"])
    expect(monitorPayload.params.name).toBe("monitor")
    expect(monitorPayload.params.arguments).toMatchObject({ signature: "a.B#c", duration: 30 })
    for (const duration of ["", "0", "1.5", "3601", "abc"]) {
      expect(validateAction(actionIndex("Monitor"), ["a.B#c", "", duration])).toBe(false)
    }

    const changeResultPayload = parseToolCall(actionIndex("ChangeResult"),
      ["a.B#c", "", "int", "a.Inner#call", "asm", "false", "$_ = 1;"])
    expect(changeResultPayload.params.name).toBe("change_result")
    expect(changeResultPayload.params.arguments.innerMethod).toBe("call")
    expect(changeResultPayload.params.arguments.engine).toBe("asm")
    expect(changeResultPayload.params.arguments.includeNested).toBe(false)
    expect(changeResultPayload.params.arguments.body).toBe("$_ = 1;")
  })

  test("hit limit is optional for watch, outer watch and trace", () => {
    for (const actionName of ["Watch", "OuterWatch", "Trace"]) {
      const index = actionIndex(actionName)
      const values = buildInitialFormValues(index)
      values[0] = "demo.Service#run"
      if (actionName === "OuterWatch") values[2] = "demo.Inner#call"
      expect(parseToolCall(index, values).params.arguments).not.toHaveProperty("maxHit")
      const last = menu[index].params.findIndex(param => param.name.startsWith("MaxHit"))
      expect(menu[index]?.params[last]?.name).toContain("MaxHit")
      values[last] = "500"
      expect(validateAction(index, values)).toBe(true)
      expect(parseToolCall(index, values).params.arguments.maxHit).toBe(500)
      for (const invalid of ["0", "-1", "1.5", "abc"]) {
        values[last] = invalid
        expect(validateAction(index, values)).toBe(false)
      }
    }
  })

  test("class-target actions expose an optional hash and omit it when blank", () => {
    const classTargetActions = ["Watch", "OuterWatch", "Trace", "LineWatch", "Monitor", "ChangeBody", "ChangeResult", "Decompile", "FindSubclasses"]
    for (const actionName of classTargetActions) {
      const index = actionIndex(actionName)
      expect(menu[index]?.params[1]?.name).toBe("ClassLoaderHash (optional)")
      const values = buildInitialFormValues(index)
      if (["Watch", "OuterWatch", "Trace", "LineWatch", "Monitor"].includes(actionName)) {
        values[0] = "demo.Service#run"
      } else if (["ChangeBody", "ChangeResult"].includes(actionName)) {
        values[0] = "demo.Service#run"
        values[actionName === "ChangeBody" ? 4 : 6] = "return;"
        if (actionName === "ChangeResult") {
          values[3] = "demo.Inner#call"
        }
      } else {
        values[0] = "demo.Service"
      }
      expect(parseToolCall(index, values).params.arguments.classLoaderHash).toBeUndefined()
    }

    for (const actionName of ["Eval", "Exec"]) {
      const index = actionIndex(actionName)
      expect(menu[index]?.params[1]?.name).toBe("ClassLoaderHash (optional)")
      expect(parseToolCall(index, buildInitialFormValues(index)).params.arguments.classLoaderHash).toBeUndefined()
    }
  })

  test("line watch targets a method and source line", () => {
    const index = actionIndex("LineWatch")
    const values = ["a.B#run", " 1a ", "51", "2", "4", " return locals.n ", "7"]
    expect(validateAction(index, values)).toBe(true)
    expect(parseToolCall(index, values).params).toMatchObject({
      name: "line_watch",
      arguments: { signature: "a.B#run", classLoaderHash: "1a", line: 51, printFormat: 2, depthForJson: 4, engine: "groovy", script: "return locals.n", maxHit: 7 }
    })
    for (const line of ["0", "65536", "-2", "1.1", ""]) {
      values[2] = line
      expect(validateAction(index, values)).toBe(false)
    }
  })

  test("menu preserves expected action count", () => {
    expect(menu.map((item) => item.name)).toEqual(["Watch", "OuterWatch", "Trace", "LineWatch", "Monitor", "ChangeBody", "ChangeResult", "Decompile", "FindSubclasses", "Eval", "Exec", "GroovyLibrary", "KotlinPlugin", "Reset"])
  })
})
