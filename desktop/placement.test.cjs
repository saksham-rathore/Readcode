const { test } = require("node:test");
const assert = require("node:assert/strict");
const { appOrigin, placement, selectDisplay } = require("./placement.cjs");

const external = { id: 1, bounds: { x: -1920, y: 0, width: 1920, height: 1080 },
  workArea: { x: -1920, y: 40, width: 1920, height: 1040 } };
const builtIn = { id: 2, bounds: { x: 0, y: 0, width: 1512, height: 982 },
  workArea: { x: 0, y: 38, width: 1512, height: 890 } };
const housing = { id: 2, x: 655, y: 0, width: 202, depth: 38 };

test("Windows centers the notch in the work area on a secondary monitor", () => {
  const result = placement(external, null, false, "win32");
  assert.deepEqual(result.bounds, { x: -1079, y: 46, width: 238, height: 38 });
  assert.equal(result.layout.mode, "virtual");
});

test("macOS prefers the actual camera housing when the workspace is on an external screen", () => {
  assert.deepEqual(selectDisplay([external, builtIn], external, [housing]), { display: builtIn, housing });
  const result = placement(builtIn, housing, false, "darwin");
  assert.deepEqual(result.housingBounds, { x: 652, y: 0, width: 208, height: 39 });
  assert.equal(result.bounds.y, builtIn.bounds.y + housing.depth);
  assert.equal(result.bounds.x + result.bounds.width / 2, 756);
  assert.equal(result.layout.mode, "physical");
  assert.equal(placement(builtIn, housing, true, "darwin").bounds.y, result.bounds.y);
});

test("detached, mismatched, and missing housings fall back to the visible work area", () => {
  const target = selectDisplay([external], external, [housing]);
  assert.equal(target.housing, undefined);
  const result = placement(target.display, target.housing, true, "darwin");
  assert.equal(result.bounds.y, external.workArea.y + 6);
  assert.equal(result.layout.mode, "mac-fallback");
  assert.equal(result.housingBounds, null);
});

test("release origin requires HTTPS and development only permits loopback HTTP", () => {
  assert.equal(appOrigin("https://readcode.example", false), "https://readcode.example");
  assert.equal(appOrigin("http://localhost:3000", true), "http://localhost:3000");
  assert.throws(() => appOrigin("http://localhost:3000", false));
  assert.throws(() => appOrigin("http://readcode.example", true));
  assert.throws(() => appOrigin("https://readcode.example/workspace", false));
});
