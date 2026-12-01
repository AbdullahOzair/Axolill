-- One lead pipeline: every lead gets an `inquiry` row so it is worked and reported in
-- Leads & Conversions. Work With Us already did this; client-portal briefs and
-- contact-form messages did not. Backfill them. Data only, no schema change.
--
-- Portal briefs were stored as text ("Project: X\nType: Y\n\n...\nTimeline: Z"), so the
-- title and timeline are recovered from that text. Country was never collected: 'ZZ'.
-- `won` maps to `converted` (linked to the lead's client); `lost` gets a placeholder
-- reason because the pipeline requires one.
INSERT INTO `inquiry` (`id`, `reference`, `fingerprint`, `type`, `country`, `phone`, `title`, `categories`,
  `timeline`, `stage`, `convertedClientId`, `convertedAt`, `lostReason`)
SELECT l.`id`,
  'AX-' || upper(hex(randomblob(6))),
  'lead:' || l.`id`,
  CASE WHEN l.`source` = 'portal_intake' THEN 'PROJECT' ELSE 'GUIDANCE' END,
  'ZZ',
  u.`phone`,
  CASE WHEN l.`message` LIKE 'Project: %'
    THEN trim(substr(l.`message`, 10, instr(l.`message` || char(10), char(10)) - 10)) END,
  json_array(coalesce(l.`service`, 'General consultation')),
  CASE WHEN instr(l.`message`, char(10) || 'Timeline: ') > 0
    THEN trim(substr(l.`message`, instr(l.`message`, char(10) || 'Timeline: ') + 11)) END,
  CASE l.`status` WHEN 'won' THEN 'converted' ELSE l.`status` END,
  CASE WHEN l.`status` = 'won' THEN l.`clientId` END,
  CASE WHEN l.`status` = 'won' THEN l.`updatedAt` END,
  CASE WHEN l.`status` = 'lost' THEN 'Marked lost before Contact leads moved into Leads & Conversions.' END
FROM `lead` l LEFT JOIN `user` u ON u.`id` = l.`clientId`
WHERE NOT EXISTS (SELECT 1 FROM `inquiry` i WHERE i.`id` = l.`id`);
--> statement-breakpoint
-- History for the backfilled rows: the original submission, then (when the lead had
-- moved on) a note that its status was carried over. Kind 'imported', not 'stage', so
-- response-time and funnel metrics aren't skewed by migration timestamps.
INSERT INTO `inquiry_activity` (`id`, `inquiryId`, `kind`, `newStage`, `description`, `createdAt`)
SELECT lower(hex(randomblob(16))), l.`id`, 'submitted', 'new',
  CASE WHEN l.`source` = 'portal_intake' THEN 'Project brief submitted through the client portal.'
    ELSE 'Message submitted through the contact form.' END,
  l.`createdAt`
FROM `lead` l JOIN `inquiry` i ON i.`id` = l.`id`
WHERE i.`fingerprint` = 'lead:' || l.`id`
  AND NOT EXISTS (SELECT 1 FROM `inquiry_activity` a WHERE a.`inquiryId` = l.`id`);
--> statement-breakpoint
INSERT INTO `inquiry_activity` (`id`, `inquiryId`, `kind`, `previousStage`, `newStage`, `description`, `createdAt`)
SELECT lower(hex(randomblob(16))), i.`id`, 'imported', 'new', i.`stage`,
  'Status carried over from Contact leads.', unixepoch()
FROM `inquiry` i
WHERE i.`fingerprint` = 'lead:' || i.`id` AND i.`stage` <> 'new'
  AND NOT EXISTS (SELECT 1 FROM `inquiry_activity` a WHERE a.`inquiryId` = i.`id` AND a.`kind` = 'imported');
