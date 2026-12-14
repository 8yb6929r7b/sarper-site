import { test } from "node:test";
import assert from "node:assert/strict";
import { typesForGrade, pickQuestions, buildPlan, videoQuery } from "../public/logic.js";
import { score } from "../netlify/functions/videos.mjs";

test("çalışma tipleri sınıfa göre", () => {
  assert.deepEqual(typesForGrade("5"), ["yazili", "tekrar"]);
  assert.deepEqual(typesForGrade("8"), ["yazili", "tekrar", "lgs"]);
  assert.deepEqual(typesForGrade("12"), ["yazili", "tekrar", "yks"]);
  assert.deepEqual(typesForGrade("mezun"), ["yks"]);
});

const qs = [
  { id: 1, kind: "test", difficulty: 3, stem: "a" },
  { id: 2, kind: "klasik", difficulty: 2, stem: "b" },
  { id: 3, kind: "test", difficulty: 1, stem: "c" },
];

test("yazılıda klasik sorular önce gelir", () => {
  assert.deepEqual(pickQuestions(qs, "yazili").map((q) => q.id), [2, 3, 1]);
});

test("LGS/YKS'de yalnızca test soruları, kolaydan zora", () => {
  assert.deepEqual(pickQuestions(qs, "lgs").map((q) => q.id), [3, 1]);
});

test("plan her konu için bir gün ve bir genel tekrar günü içerir", () => {
  const plan = buildPlan("yazili", [{ name: "A" }, { name: "B" }]);
  assert.equal(plan.length, 3);
  assert.match(plan[2].text, /Genel tekrar/);
  assert.equal(buildPlan("tekrar", [{ name: "A" }, { name: "B" }, { name: "C" }]).length, 3);
});

test("video arama sorgusu", () => {
  assert.equal(videoQuery({ type: "lgs", grade: "8" }, { subject: "Matematik", name: "Üslü İfadeler" }), "LGS Matematik Üslü İfadeler konu anlatımı");
  assert.equal(videoQuery({ type: "yks" }, { exam: "TYT", subject: "Fizik", name: "Optik" }), "TYT Fizik Optik konu anlatımı");
});

test("video puanı izlenme ve beğeni arttıkça artar", () => {
  const a = score({ views: 1_000_000, likes: 20_000 });
  const b = score({ views: 100_000, likes: 2_000 });
  const c = score({ views: 1_000_000, likes: 40_000 });
  assert.ok(a > b);
  assert.ok(c > a);
});
