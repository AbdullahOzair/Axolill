export type MeetingConfirmation = {
  eventId: string;
  startsAt: number;
  durationMinutes: number;
  timeZone: string;
  lease: string;
};

/** Only the original calendar connection can recover an outstanding event. */
export async function claimMeetingConfirmation(db: D1Database, input: {
  meetingId: string;
  organizerId: string;
  connectionId: string;
  startsAt: number;
  durationMinutes: number;
  timeZone: string;
}) {
  const candidate = "a" + crypto.randomUUID().replaceAll("-", "");
  const claim = await db.prepare(`insert into meeting_confirmation
    (meetingId,organizerId,connectionId,eventId,startsAt,durationMinutes,timeZone,lease,leaseUntil)
    select ?,?,?,?,?,?,?,?,unixepoch()+60
    where exists(select 1 from meeting where id=? and status='requested')
    on conflict(meetingId) do update set lease=excluded.lease,leaseUntil=excluded.leaseUntil
    where meeting_confirmation.organizerId=excluded.organizerId
      and meeting_confirmation.connectionId=excluded.connectionId
      and meeting_confirmation.leaseUntil<=unixepoch()
    returning eventId,startsAt,durationMinutes,timeZone,lease`)
    .bind(input.meetingId, input.organizerId, input.connectionId,
      candidate, input.startsAt, input.durationMinutes,
      input.timeZone, crypto.randomUUID(), input.meetingId)
    .first<MeetingConfirmation>();
  return claim && { ...claim, firstAttempt: claim.eventId === candidate };
}
