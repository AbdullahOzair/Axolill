import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { claimMeetingConfirmation } from "../lib/meeting-confirmation";

test("one calendar owns confirmation and retries preserve the original event and time", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    for (const name of readdirSync("drizzle").filter(item => item.endsWith(".sql")).sort()) {
      sqlite.exec(readFileSync(`drizzle/${name}`, "utf8"));
    }
    sqlite.exec(`insert into meeting(id,title,attendeeName,attendeeEmail,scheduledAt,status)
      values('meeting','Test','Client','client@example.invalid',1700000000,'requested')`);
    const db = { prepare: sql => ({ bind: (...params) => ({
      first: async () => sqlite.prepare(sql).get(...params) ?? null,
    }) }) };
    const request = { meetingId:"meeting", organizerId:"admin", connectionId:"calendar",
      startsAt:1700000000000, durationMinutes:30, timeZone:"UTC" };
    const [first, concurrent] = await Promise.all([
      claimMeetingConfirmation(db, request), claimMeetingConfirmation(db, request),
    ]);
    assert.ok(first);
    assert.equal(first.firstAttempt, true);
    assert.equal(concurrent, null);
    assert.match(first.eventId, /^[a-v0-9]{5,1024}$/);
    sqlite.exec("update meeting_confirmation set leaseUntil=unixepoch()-1");
    assert.equal(await claimMeetingConfirmation(db,{...request, organizerId:"other-admin"}), null);
    assert.equal(await claimMeetingConfirmation(db,{...request, connectionId:"new-calendar"}), null);
    const retry = await claimMeetingConfirmation(db,{...request, startsAt:1800000000000, durationMinutes:45});
    assert.equal(retry.eventId, first.eventId);
    assert.equal(retry.firstAttempt, false);
    assert.equal(retry.startsAt, first.startsAt);
    assert.equal(retry.durationMinutes, first.durationMinutes);
    assert.notEqual(retry.lease, first.lease);
    sqlite.exec("update meeting set status='scheduled'");
    assert.equal(await claimMeetingConfirmation(db, request), null);
  } finally { sqlite.close(); }
});
