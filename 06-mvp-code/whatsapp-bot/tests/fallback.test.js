import test from "node:test";
import assert from "node:assert/strict";
import { createNumberMenu, buttonIdOf } from "../lib.js";

const tombol = [{ id: "ok:1", text: "Setuju" }, { id: "m:menu", text: "Menu" }];

test("angka: hanya navigasi, sekali pakai, per chat", () => {
  const n = createNumberMenu();
  assert.equal(n.render("a", "x", tombol), "x");
  assert.equal(n.take("b", "1"), null);
  assert.equal(n.take("a", "1"), "m:menu");
  assert.equal(n.take("a", "1"), null);
});
test("angka: kedaluwarsa, di luar rentang, ditimpa balasan tanpa tombol", () => {
  let t = 0;
  const n = createNumberMenu(10, () => t);
  n.render("a", "x", tombol); t = 11; assert.equal(n.take("a", "1"), null);
  n.render("a", "x", tombol); assert.equal(n.take("a", "9"), null);
  n.render("a", "x", tombol); n.render("a", "y"); assert.equal(n.take("a", "1"), null);
});
test("balasan list terbaca", () => {
  assert.equal(buttonIdOf({ listResponseMessage: { singleSelectReply: { selectedRowId: "m:menu" } } }), "m:menu");
});
