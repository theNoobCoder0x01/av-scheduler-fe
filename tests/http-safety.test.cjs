const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseByteRange } = require("../api-server/lib/byte-range.ts");
const { isAllowedOrigin, isLocalHost } = require("../api-server/lib/local-access.ts");

test("media ranges handle suffixes, open ends, oversized ends and malformed input", () => {
  assert.deepEqual(parseByteRange("bytes=10-19", 100), { start: 10, end: 19 });
  assert.deepEqual(parseByteRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange("bytes=-200", 100), { start: 0, end: 99 });
  assert.deepEqual(parseByteRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange("bytes=90-1000", 100), { start: 90, end: 99 });
  for (const header of ["bytes=-", "bytes=-0", "bytes=NaN-2", "bytes=100-", "bytes=20-10", "bytes=1-2,3-4", "items=1-2", "bytes=999999999999999999999-"]) {
    assert.equal(parseByteRange(header, 100), null, header);
  }
  assert.equal(parseByteRange("bytes=0-", 0), null);
});

test("HTTP and WebSocket local access policy rejects foreign origins and DNS rebinding hosts", () => {
  assert.equal(isAllowedOrigin("http://localhost:8082"), true);
  assert.equal(isAllowedOrigin("http://localhost:3000"), true);
  assert.equal(isAllowedOrigin(undefined), true);
  assert.equal(isAllowedOrigin("https://untrusted.example"), false);
  assert.equal(isAllowedOrigin("null"), false);
  assert.equal(isLocalHost("127.0.0.1:8082"), true);
  assert.equal(isLocalHost("rebind.example:8082"), false);
});
