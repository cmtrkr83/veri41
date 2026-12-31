/// Talep/İtiraz modülü: "oyss" (OYSS Sorun Bildirim) türü kabul edilir ve etiketiyle döner.
"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startServer, userToken } = require("./helpers");

let srv;
before(async () => { srv = await startServer(4115); });
after(async () => { await srv.stop(); });

test("oyss türünde talep oluşturulabilir ve listelenir", async () => {
  const fd = new FormData();
  fd.append("type", "oyss");
  fd.append("title", "OYSS ekran hatası");
  fd.append("description", "Adı Soyadı: Ali Veli\nGörevi: Öğretmen");
  const r = await fetch(srv.base + "/api/requests", {
    method: "POST",
    headers: { Authorization: "Bearer " + userToken() },
    body: fd,
  });
  assert.equal(r.status, 201);
  const created = await r.json();
  assert.equal(created.type, "oyss");
  assert.equal(created.typeLabel, "OYSS Sorun Bildirim");

  const list = await (await fetch(srv.base + "/api/requests", {
    headers: { Authorization: "Bearer " + userToken() },
  })).json();
  const found = list.find((x) => x.id === created.id);
  assert.equal(found.typeLabel, "OYSS Sorun Bildirim");
});
