import { describe, test, expect } from "vitest";
import { ConsolaReporter, LogLevels, LogObject, createConsola } from "../src";

describe("consola", () => {
  test("can set level", () => {
    const consola = createConsola();
    expect(consola.level).toBe(1);

    for (let i = 0; i <= 5; i++) {
      consola.level = i;
      expect(consola.level).toBe(i);
    }
  });

  test("silent log level does't print logs", async () => {
    const logs: LogObject[] = [];
    const TestReporter: ConsolaReporter = {
      log(logObj) {
        logs.push(logObj);
      },
    };

    const consola = createConsola({
      throttle: 100,
      level: LogLevels.silent,
      reporters: [TestReporter],
    });

    for (let i = 0; i < 10; i++) {
      consola.log("SPAM");
    }

    await wait(200);
    expect(logs.length).toBe(0);
  });

  test("can see spams without ending log", async () => {
    const logs: LogObject[] = [];
    const TestReporter: ConsolaReporter = {
      log(logObj) {
        logs.push(logObj);
      },
    };

    const consola = createConsola({
      throttle: 100,
      level: LogLevels.info,
      reporters: [TestReporter],
    });
    for (let i = 0; i < 10; i++) {
      consola.log("SPAM");
    }
    await wait(300);
    expect(logs.length).toBe(7);
    // 6 + Last one indicating it repeated 4

    expect(logs.at(-1)!.args).toEqual(["SPAM", "(repeated 4 times)"]);
  });
});

describe("tagged reporters", () => {
  test("directs logs to the matching tag hierarchy", () => {
    const allLogs: LogObject[] = [];
    const auditLogs: LogObject[] = [];
    const financeLogs: LogObject[] = [];

    const consola = createConsola({
      level: LogLevels.info,
      reporters: [
        {
          log(logObj) {
            allLogs.push(logObj);
          },
        },
      ],
    });

    consola.addReporter({
      tag: "audit",
      log(logObj) {
        auditLogs.push(logObj);
      },
    });
    consola.addReporter("audit:finance", {
      log(logObj) {
        financeLogs.push(logObj);
      },
    });

    consola.withTag("audit").info("audit");
    consola.withTag("audit:finance").info("finance");
    consola.withTag("auditor").info("auditor");

    expect(allLogs.map(({ tag }) => tag)).toEqual([
      "audit",
      "audit:finance",
      "auditor",
    ]);
    expect(auditLogs.map(({ tag }) => tag)).toEqual(["audit", "audit:finance"]);
    expect(financeLogs.map(({ tag }) => tag)).toEqual(["audit:finance"]);
  });

  test("delivers a reporter only once when multiple scopes match", () => {
    const logs: LogObject[] = [];
    const reporter: ConsolaReporter = {
      log(logObj) {
        logs.push(logObj);
      },
    };
    const consola = createConsola({
      level: LogLevels.info,
      reporters: [],
    });

    consola.addReporter(reporter, "audit");
    consola.addReporter(reporter, ["audit", "audit:finance"]);
    consola.withTag("audit:finance").info("finance");

    expect(logs).toHaveLength(1);
  });

  test("applies additions and removals to the next message", () => {
    const existingLogs: string[] = [];
    const lateLogs: string[] = [];

    const consola = createConsola({
      level: LogLevels.info,
      reporters: [],
    });
    const lateReporter: ConsolaReporter = {
      log(logObj) {
        lateLogs.push(logObj.args[0]);
      },
    };
    const existingReporter: ConsolaReporter = {
      log(logObj) {
        existingLogs.push(logObj.args[0]);
      },
    };
    const changingReporter: ConsolaReporter = {
      log() {
        consola.addReporter(lateReporter, "audit");
        consola.removeReporter(existingReporter, "audit");
      },
    };

    consola.addReporter(changingReporter, "audit");
    consola.addReporter(existingReporter, "audit");
    consola.withTag("audit").info("first");
    consola.withTag("audit").info("second");

    expect(existingLogs).toEqual(["first"]);
    expect(lateLogs).toEqual(["second"]);
  });

  test("shares one registry across derived instances", () => {
    const logs: string[] = [];
    const reporter: ConsolaReporter = {
      log(logObj) {
        logs.push(logObj.tag);
      },
    };
    const consola = createConsola({
      level: LogLevels.info,
      reporters: [],
    });
    const audit = consola.withTag("audit");
    const finance = consola.withTag("audit:finance");

    audit.addReporter(reporter);
    finance.info("from finance");
    consola.withTag("audit").info("from audit");
    consola.withTag("other").info("from other");

    expect(logs).toEqual(["audit:finance", "audit"]);

    consola.removeReporter(reporter);
    consola.withTag("audit").info("after removal");

    expect(logs).toEqual(["audit:finance", "audit"]);
  });
});

function wait(delay) {
  return new Promise((resolve) => {
    setTimeout(resolve, delay);
  });
}
