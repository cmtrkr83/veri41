/// Okul profili sözleşmesi:
/// - gradeShifts yalnız 5-12. sınıflar ve sabahci/oglenci/normal değerleriyle kaydedilir.
/// - gradeShifts gönderilmeyen eski istemci isteği mevcut şube bilgilerini korur.
"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startServer, userToken } = require("./helpers");

let srv;
before(async () => { srv = await startServer(4112); });
after(async () => { await srv.stop(); });

function putProfile(body) {
  return fetch(srv.base + "/api/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + userToken() },
    body: JSON.stringify(body),
  });
}

test("profile gradeShifts kaydedilir ve bilinmeyen degerler filtrelenir", async () => {
  const r = await putProfile({
    schoolName: "Atatürk Ortaokulu",
    city: "Ankara",
    district: "Çankaya",
    studentCount: "500",
    gradeShifts: { "5": "sabahci", "6": "oglenci", "7": "normal", "8": "gecersiz", "13": "sabahci", "9": 5 },
  });
  assert.equal(r.status, 200);
  const profile = await r.json();
  assert.deepEqual(profile.gradeShifts, { "5": "sabahci", "6": "oglenci", "7": "normal" });

  const users = JSON.parse(fs.readFileSync(path.join(srv.dir, "users.json"), "utf8"));
  assert.deepEqual(users["kullanici@test.local"].profile.gradeShifts, { "5": "sabahci", "6": "oglenci", "7": "normal" });
});

test("gradeShifts gonderilmeyen istek mevcut sube bilgilerini korur", async () => {
  const r = await putProfile({ schoolName: "Atatürk Ortaokulu", city: "Ankara", district: "Çankaya" });
  assert.equal(r.status, 200);
  const profile = await r.json();
  assert.deepEqual(profile.gradeShifts, { "5": "sabahci", "6": "oglenci", "7": "normal" });
});

test("bos gradeShifts sube bilgilerini temizler", async () => {
  const r = await putProfile({ schoolName: "Atatürk Ortaokulu", gradeShifts: {} });
  assert.equal(r.status, 200);
  const profile = await r.json();
  assert.deepEqual(profile.gradeShifts, {});
});

test("schoolName kullanici tarafindan degistirilemez", async () => {
  const usersPath = path.join(srv.dir, "users.json");
  const users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  users["kullanici@test.local"].profile.schoolName = "Kayıtlı Okul";
  fs.writeFileSync(usersPath, JSON.stringify(users, null, 2));

  const r = await putProfile({ schoolName: "Değiştirilmiş Okul", schoolCode: "123" });
  assert.equal(r.status, 200);
  const profile = await r.json();
  assert.equal(profile.schoolName, "Kayıtlı Okul");

  const after = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  assert.equal(after["kullanici@test.local"].profile.schoolName, "Kayıtlı Okul");
});
