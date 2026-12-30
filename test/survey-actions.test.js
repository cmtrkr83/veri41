/// Anket işlemleri:
/// - DELETE /api/surveys/:id/responses: anketi silmeden yalnız o anketin yanıtlarını temizler (admin).
/// - POST /api/surveys/:id/duplicate: soruları yeni id'lerle kopyalar, yanıtları kopyalamaz (admin).
"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startServer, adminToken, userToken } = require("./helpers");

let srv;
const NOW = Date.now();

function writeData(name, obj) {
  fs.writeFileSync(path.join(srv.dir, name), JSON.stringify(obj, null, 2));
}
function readData(name) {
  return JSON.parse(fs.readFileSync(path.join(srv.dir, name), "utf8"));
}

before(async () => {
  srv = await startServer(4113);
  writeData("surveys.json", {
    surveys: [
      {
        id: "s1",
        title: "Okulların ve Şubelerinin Eğitim Şekillerinin Tespit Edilmesi Uygulaması",
        description: "Açıklama",
        createdBy: "admin@test.local",
        createdAt: NOW - 1000,
        expiresAt: NOW + 5 * 24 * 60 * 60 * 1000,
        allowEdit: true,
        targetType: "group",
        targetOwnership: "all",
        targetRoles: ["lise", "ortaokul"],
        questions: [
          { id: "q1", type: "open_ended", title: "Soru 1", required: true, order: 0, options: [], validation: "number" },
          { id: "q2", type: "multiple_choice", title: "Soru 2", required: true, order: 1, options: ["A", "B"], validation: "none" },
        ],
      },
      {
        id: "s2",
        title: "Diğer Anket",
        description: "",
        createdBy: "admin@test.local",
        createdAt: NOW - 1000,
        expiresAt: NOW + 5 * 24 * 60 * 60 * 1000,
        allowEdit: false,
        targetType: "all",
        questions: [{ id: "q3", type: "open_ended", title: "Soru", required: true, order: 0, options: [], validation: "none" }],
      },
    ],
  });
  writeData("responses.json", {
    responses: [
      { surveyId: "s1", userId: "kullanici@test.local", submittedAt: NOW - 100, answers: [{ questionId: "q1", value: "5" }] },
      { surveyId: "s1", userId: "ikinci@test.local", submittedAt: NOW - 50, answers: [{ questionId: "q1", value: "7" }] },
      { surveyId: "s2", userId: "kullanici@test.local", submittedAt: NOW - 80, answers: [{ questionId: "q3", value: "x" }] },
    ],
  });
});
after(async () => { await srv.stop(); });

test("yanıt sıfırlama ve çoğaltma admin gerektirir", async () => {
  const r1 = await fetch(srv.base + "/api/surveys/s1/responses", {
    method: "DELETE",
    headers: { Authorization: "Bearer " + userToken() },
  });
  assert.equal(r1.status, 403);
  const r2 = await fetch(srv.base + "/api/surveys/s1/duplicate", {
    method: "POST",
    headers: { Authorization: "Bearer " + userToken() },
  });
  assert.equal(r2.status, 403);
  assert.equal(readData("responses.json").responses.length, 3);
});

test("yanıtları sıfırla yalnız hedef anketin yanıtlarını siler", async () => {
  const r = await fetch(srv.base + "/api/surveys/s1/responses", {
    method: "DELETE",
    headers: { Authorization: "Bearer " + adminToken() },
  });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.deleted, 2);

  const responses = readData("responses.json").responses;
  assert.equal(responses.length, 1);
  assert.equal(responses[0].surveyId, "s2");

  const surveys = readData("surveys.json").surveys;
  assert.equal(surveys.length, 2);
  assert.equal(surveys.find((s) => s.id === "s1").questions.length, 2);

  const logs = readData("logs.json").logs;
  assert.ok(logs.some((l) => l.action === "survey_responses_clear"));
});

test("anketi çoğalt yeni id'li kopya üretir, yanıtları kopyalamaz", async () => {
  const r = await fetch(srv.base + "/api/surveys/s1/duplicate", {
    method: "POST",
    headers: { Authorization: "Bearer " + adminToken() },
  });
  assert.equal(r.status, 201);
  const copy = await r.json();
  assert.notEqual(copy.id, "s1");
  assert.equal(copy.title, "Okulların ve Şubelerinin Eğitim Şekillerinin Tespit Edilmesi Uygulaması (Kopya)");
  assert.equal(copy.questions.length, 2);
  assert.notEqual(copy.questions[0].id, "q1");
  assert.equal(copy.questions[1].options[1], "B");
  assert.ok(copy.expiresAt > Date.now());

  const surveys = readData("surveys.json").surveys;
  assert.equal(surveys.length, 3);
  // Yanıtlar olduğu gibi kalır (kopyaya yanıt taşınmaz)
  const responses = readData("responses.json").responses;
  assert.equal(responses.length, 1);
  assert.equal(responses.filter((x) => x.surveyId === copy.id).length, 0);

  const logs = readData("logs.json").logs;
  assert.ok(logs.some((l) => l.action === "survey_duplicate"));
});

test("olmayan anket için 404 döner", async () => {
  const r1 = await fetch(srv.base + "/api/surveys/yok/responses", {
    method: "DELETE",
    headers: { Authorization: "Bearer " + adminToken() },
  });
  assert.equal(r1.status, 404);
  const r2 = await fetch(srv.base + "/api/surveys/yok/duplicate", {
    method: "POST",
    headers: { Authorization: "Bearer " + adminToken() },
  });
  assert.equal(r2.status, 404);
});
