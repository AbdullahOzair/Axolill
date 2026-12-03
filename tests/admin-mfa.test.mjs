import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { validSession } from "../lib/messaging-live";

test("enforced MFA also rejects previous password-only messaging sessions", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`create table user (id text, role text, twoFactorEnabled integer);
      create table session (id text, userId text, expiresAt integer, adminMfaVerified integer);
      insert into user values ('staff','admin',1),('visitor','client',0);
      insert into session values ('password','staff',unixepoch()+60,0),
        ('verified','staff',unixepoch()+60,1),('client','visitor',unixepoch()+60,0);`);
    const env = { DB: { prepare: sql => ({ bind: (...args) => ({
      first: async () => db.prepare(sql).get(...args) ?? null,
    }) }) } };
    const admin = { id:"staff", role:"admin" };
    assert.equal(await validSession(env,{...admin, session:"password"}),true);
    env.ADMIN_MFA_REQUIRED = "true";
    assert.equal(await validSession(env,{...admin, session:"password"}),false);
    assert.equal(await validSession(env,{...admin, session:"verified"}),true);
    assert.equal(await validSession(env,{id:"visitor", role:"client", session:"client"}),true);
    db.exec("update session set expiresAt=unixepoch()-1 where id='client'");
    assert.equal(await validSession(env,{id:"visitor", role:"client", session:"client"}),false);
    db.exec("delete from session where id='password'");
    env.ADMIN_MFA_REQUIRED = "false";
    assert.equal(await validSession(env,{...admin, session:"password"}),false);
    env.ADMIN_MFA_REQUIRED = "true";
    db.exec("update user set twoFactorEnabled=0 where id='staff'");
    assert.equal(await validSession(env,{...admin, session:"verified"}),false);
  } finally { db.close(); }
});
