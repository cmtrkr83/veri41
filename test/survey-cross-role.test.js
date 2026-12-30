/// Çapraz yetkili okul anketleri:
/// - Lise+ortaokul ortak anketi çapraz yetkili kuruma tek listede (tekrarsız) görünür.
/// - Tek yanıt her iki rol görünümünde de "Yanıtlandı" sayılır; ikinci yanıt oluşmaz.
/// - Sadece ortaokula hedefli anket, ortaokul çapraz yetkisi olan lise kurumuna da düşer.
"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const jwt = require("jsonwebtoken");
const { startServer, adminToken, TEST_SECRET } = require("./helpers");

let srv;
const NOW = Date.now();
const CAPRAZ = "capraz@test.local";

function crossToken() {
  return jwt.sign({ email: CAPRAZ, role: "lise" }, TEST_SECRET, { expiresIn: "10m" });
}
function writeData(name, obj) {
  fs.writeFileSync(path.join(srv.dir, name), JSON.stringify(obj, null, 2));
}
function readData(name) {
  return JSON.parse(fs.readFileSync(path.join(srv.dir, name), "utf8"));
}

before(async () => {
  srv = await startServer(4114);
  const usersPath = path.join(srv.dir, "users.json");
  const users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  users[CAPRAZ] = {
    email: CAPRAZ,
    role: "lise",
    crossRoles: ["ortaokul"],
    profile: { schoolName: "Çapraz Lisesi", ownership: "resmi" },
    created: 1,
    lastLogin: null,
  };
  fs.writeFileSync(usersPath, JSON.stringify(users, null, 2));

  writeData("surveys.json", {
    surveys: [
      {
        id: "ortak",
        title: "Ortak Anket",
        description: "",
        createdBy: "admin@test.local",
        createdAt: NOW - 1000,
        expiresAt: NOW + 5 * 24 * 60 * 60 * 1000,
        allowEdit: false,
        targetType: "group",
        targetOwnership: "all",
        targetRoles: ["lise", "ortaokul"],
        questions: [{ id: "q1", type: "open_ended", title: "Okul adı", required: true, order: 0, options: [], validation: "none" }],
      },
      {
        id: "sadece-ortaokul",
        title: "Ortaokul Anketi",
        description: "",
        createdBy: "admin@test.local",
        createdAt: NOW - 1000,
        expiresAt: NOW + 5 * 24 * 60 * 60 * 1000,
        allowEdit: true,
        targetType: "group",
        targetOwnership: "all",
        targetRoles: ["ortaokul"],
        questions: [{ id: "q2", type: "open_ended", title: "Öğrenci sayısı", required: true, order: 0, options: [], validation: "none" }],
      },
    ],
  });
  writeData("responses.json", { responses: [] });
});
after(async () => { await srv.stop(); });

test("ortak anket çapraz yetkili kuruma tek listede ve ortak etiketiyle gelir", async () => {
  const r = await fetch(srv.base + "/api/surveys?asRole=lise", {
    headers: { Authorization: "Bearer " + crossToken() },
  });
  assert.equal(r.status, 200);
  const list = await r.json();
  const ortak = list.filter((s) => s.id === "ortak");
  assert.equal(ortak.length, 1);
  assert.equal(ortak[0].joint, true);
  assert.equal(ortak[0].submitted, false);
  // Ortaokul çapraz yetkisi sayesinde sadece ortaokula hedefli anket de görünür
  assert.equal(list.filter((s) => s.id === "sadece-ortaokul").length, 1);
  assert.equal(list.find((s) => s.id === "sadece-ortaokul").joint, false);
});

test("ortak anket bir kez doldurulunca diğer rolde de yanıtlandı görünür", async () => {
  const respondBody = { answers: [{ questionId: "q1", value: "Çapraz Lisesi" }] };
  const r1 = await fetch(srv.base + "/api/surveys/ortak/respond?asRole=lise", {
    method: "POST",
    headers: { Authorization: "Bearer " + crossToken(), "Content-Type": "application/json" },
    body: JSON.stringify(respondBody),
  });
  assert.equal(r1.status, 200);

  for (const role of ["lise", "ortaokul"]) {
    const r = await fetch(srv.base + "/api/surveys?asRole=" + role, {
      headers: { Authorization: "Bearer " + crossToken() },
    });
    const list = await r.json();
    const ortak = list.find((s) => s.id === "ortak");
    assert.equal(ortak.submitted, true, role + " görünümünde yanıtlandı olmalı");
    assert.equal(ortak.joint, true);
    assert.equal(ortak.canEdit, false);
  }

  // İkinci kez doldurulamaz; yanıt kaydı tektir
  const r2 = await fetch(srv.base + "/api/surveys/ortak/respond?asRole=ortaokul", {
    method: "POST",
    headers: { Authorization: "Bearer " + crossToken(), "Content-Type": "application/json" },
    body: JSON.stringify({ answers: [{ questionId: "q1", value: "Tekrar" }] }),
  });
  assert.equal(r2.status, 400);
  const responses = readData("responses.json").responses.filter((x) => x.surveyId === "ortak");
  assert.equal(responses.length, 1);
  assert.equal(responses[0].userId, CAPRAZ);
});

test("sadece ortaokula hedefli ankette çapraz yetkili kurum hedef ve yanıt sayısında bir kez yer alır", async () => {
  const statusBefore = await (await fetch(srv.base + "/api/surveys/sadece-ortaokul/status", {
    headers: { Authorization: "Bearer " + adminToken() },
  })).json();
  assert.equal(statusBefore.total, 1);
  assert.equal(statusBefore.users[0].email, CAPRAZ);
  assert.equal(statusBefore.submitted, 0);

  const r = await fetch(srv.base + "/api/surveys/sadece-ortaokul/respond", {
    method: "POST",
    headers: { Authorization: "Bearer " + crossToken(), "Content-Type": "application/json" },
    body: JSON.stringify({ answers: [{ questionId: "q2", value: "120" }] }),
  });
  assert.equal(r.status, 200);

  const statusAfter = await (await fetch(srv.base + "/api/surveys/sadece-ortaokul/status", {
    headers: { Authorization: "Bearer " + adminToken() },
  })).json();
  assert.equal(statusAfter.total, 1);
  assert.equal(statusAfter.submitted, 1);
});
