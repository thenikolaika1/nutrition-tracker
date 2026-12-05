// Preloaded into every browser suite (node -r). The suites' test data was
// built around 5 December 2026 (tests/fixtures/sample-export.json), so the
// "current date" is pinned to TEST_NOW in BOTH the Node process and every
// browser page, while time still flows normally. This keeps the results the
// same whenever and wherever the suites run. Suites that drive the clock
// themselves (page.clock) run with PIN_CLOCK=0.
const PIN = process.env.TEST_NOW;
if (PIN && process.env.PIN_CLOCK !== "0") {
  const offset = new Date(PIN).getTime() - Date.now();
  const Real = Date;
  class PinnedDate extends Real {
    constructor(...a) {
      if (a.length === 0) super(Real.now() + offset);
      else super(...a);
    }
    static now() {
      return Real.now() + offset;
    }
  }
  globalThis.Date = PinnedDate;
  const pw = require("playwright");
  const shiftScript = (off) => {
    const R = Date;
    class D extends R {
      constructor(...a) {
        if (a.length === 0) super(R.now() + off);
        else super(...a);
      }
      static now() {
        return R.now() + off;
      }
    }
    globalThis.Date = D;
  };
  const origLaunch = pw.chromium.launch.bind(pw.chromium);
  pw.chromium.launch = async (...args) => {
    const browser = await origLaunch(...args);
    const origNew = browser.newContext.bind(browser);
    browser.newContext = async (opts) => {
      const ctx = await origNew(opts);
      await ctx.addInitScript(shiftScript, offset);
      return ctx;
    };
    return browser;
  };
}
