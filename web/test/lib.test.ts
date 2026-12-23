import assert from "node:assert/strict";
import { test } from "node:test";
import { blocks, countdown, rupees } from "../src/lib/format.ts";
import { match } from "../src/lib/router.ts";
import { sseParser } from "../src/lib/sse.ts";

test("frames survive being cut at any point", () => {
  const stream = 'data: {"type":"text","delta":"₹300"}\r\n\r\n: ping\n\ndata: a\ndata: b\n\nevent: x\ndata:c\n\n';
  for (let cut = 0; cut <= stream.length; cut++) {
    const push = sseParser();
    const got = [...push(stream.slice(0, cut)), ...push(stream.slice(cut))];
    assert.deepEqual(got, ['{"type":"text","delta":"₹300"}', "a\nb", "c"], `cut at ${cut}`);
  }
});

test("one character at a time, and an unfinished frame is not reported", () => {
  const push = sseParser();
  assert.deepEqual([..."data: one\n\ndata: tw"].flatMap((c) => push(c)), ["one"]);
});

test("bold, lists and line breaks", () => {
  assert.deepEqual(
    blocks("Two **good** ones:\n1. Dosa\n\n2. Idli\n\nWhich?\nTell me").map((b) => [b.type, b.lines.length]),
    [["p", 1], ["ol", 2], ["p", 2]],
  );
  assert.deepEqual(blocks("a **b**")[0].lines[0], [
    { text: "a ", bold: false },
    { text: "b", bold: true },
  ]);
});

test("html and unfinished markers stay as text", () => {
  assert.equal(blocks("<img src=x onerror=alert(1)>")[0].lines[0][0].text, "<img src=x onerror=alert(1)>");
  assert.equal(blocks("a **b")[0].lines[0].map((s) => s.text).join(""), "a **b");
  assert.equal(blocks("****")[0].lines[0][0].text, "****");
});

test("money and countdown", () => {
  assert.equal(rupees(123456), "₹1,23,456");
  assert.equal(countdown(61_000), "1:01");
  assert.equal(countdown(-5), "0:00");
});

test("routes", () => {
  assert.deepEqual(match("/"), { page: "home" });
  assert.deepEqual(match("/connect/"), { page: "connect" });
  assert.deepEqual(match("/approve/conf_a-b"), { page: "approve", id: "conf_a-b" });
  assert.deepEqual(match("/group/X1"), { page: "group", id: "X1" });
  for (const bad of ["/approve", "/orders/1", "/group/a/b", "/group/%E0%A4%A", "/nope"])
    assert.deepEqual(match(bad), { page: "missing" }, bad);
});
