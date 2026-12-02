CREATE TABLE `connect_delivery` (
	`id` text PRIMARY KEY NOT NULL,
	`notificationId` text NOT NULL,
	`deviceId` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`nextAt` integer DEFAULT (unixepoch()) NOT NULL,
	`lease` text,
	`lastCode` integer,
	FOREIGN KEY (`notificationId`) REFERENCES `connect_notification`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`deviceId`) REFERENCES `connect_device`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `connect_delivery_device_uq` ON `connect_delivery` (`notificationId`,`deviceId`);--> statement-breakpoint
CREATE INDEX `connect_delivery_pending_idx` ON `connect_delivery` (`status`,`nextAt`);--> statement-breakpoint
CREATE TABLE `connect_device` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`sessionId` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`authSecret` text NOT NULL,
	`label` text NOT NULL,
	`browser` text NOT NULL,
	`platform` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`createdAt` integer DEFAULT (unixepoch()) NOT NULL,
	`updatedAt` integer DEFAULT (unixepoch()) NOT NULL,
	`succeededAt` integer,
	`failedAt` integer,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sessionId`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `connect_device_endpoint_unique` ON `connect_device` (`endpoint`);--> statement-breakpoint
CREATE INDEX `connect_device_user_idx` ON `connect_device` (`userId`,`active`);--> statement-breakpoint
CREATE INDEX `connect_device_session_idx` ON `connect_device` (`sessionId`);--> statement-breakpoint
CREATE TABLE `connect_notification` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))) NOT NULL,
	`userId` text NOT NULL,
	`event` text NOT NULL,
	`category` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`entity` text NOT NULL,
	`entityId` text NOT NULL,
	`key` text NOT NULL,
	`readAt` integer,
	`archivedAt` integer,
	`createdAt` integer DEFAULT (unixepoch()) NOT NULL,
	`dispatchedAt` integer,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `connect_notification_feed_idx` ON `connect_notification` (`userId`,`archivedAt`,`createdAt`);--> statement-breakpoint
CREATE INDEX `connect_notification_outbox_idx` ON `connect_notification` (`dispatchedAt`,`createdAt`);--> statement-breakpoint
CREATE UNIQUE INDEX `connect_notification_recipient_event_uq` ON `connect_notification` (`userId`,`key`);--> statement-breakpoint
CREATE TABLE `connect_preference` (
	`userId` text PRIMARY KEY NOT NULL,
	`config` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TRIGGER connect_inquiry_received AFTER INSERT ON inquiry
WHEN 1
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'inquiry_received', 'requests', 'New website inquiry', 'Review the submitted inquiry.', 'inquiry', new.id, 'inquiry_received:'||new.id
  FROM (SELECT id AS recipient FROM user WHERE role='admin') recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_request_received AFTER UPDATE OF source ON lead
WHEN old.source='portal_intake_pending' AND new.source='portal_intake'
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'request_received', 'requests', 'Project brief received', 'Axonill will review your project brief.', 'request', new.id, 'request_received:'||new.id
  FROM (SELECT new.clientId AS recipient) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_request_submitted AFTER UPDATE OF source ON lead
WHEN old.source='portal_intake_pending' AND new.source='portal_intake'
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'request_submitted', 'requests', 'New client project brief', 'A client submitted a project brief.', 'request', new.id, 'request_submitted:'||new.id
  FROM (SELECT id AS recipient FROM user WHERE role='admin') recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_contact_received AFTER INSERT ON lead
WHEN coalesce(new.source,'') not in ('portal_intake','work_with_us','client_engagement') AND lower(new.source) in ('contact','contact_form','website')
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'contact_received', 'requests', 'New contact request', 'A visitor submitted an inquiry.', 'request', new.id, 'contact_received:'||new.id
  FROM (SELECT id AS recipient FROM user WHERE role='admin') recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_request_status AFTER UPDATE OF status ON lead
WHEN old.status != new.status AND new.clientId IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'request_status', 'requests', 'Project request updated', 'Check the latest update in your workspace.', 'request', new.id, 'request-status:'||new.id||':'||new.status||':'||new.updatedAt
  FROM (SELECT new.clientId AS recipient) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_request_file AFTER INSERT ON lead_attachment
WHEN EXISTS(SELECT 1 FROM lead WHERE id=new.leadId AND source!='portal_intake_pending')
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'request_file', 'files', 'Client attached a reference file', 'A file was added to a project brief.', 'request', new.leadId, 'request-file:'||new.id
  FROM (SELECT id AS recipient FROM user WHERE role='admin') recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_quote_sent AFTER UPDATE OF status ON quotation
WHEN new.status='sent' AND old.status!='sent'
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'quote_sent', 'quotations', 'Quotation ready to review', 'Review the latest quotation or submit a response.', 'quotation', new.id, 'quote-sent:'||new.id||':'||new.version
  FROM (SELECT new.clientId AS recipient) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_quote_response AFTER UPDATE OF status ON quotation
WHEN new.status in ('accepted','declined','revision_requested') AND old.status!=new.status
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'quote_response', 'quotations', 'Quotation response recorded', 'Review the client decision on this quotation.', 'quotation', new.id, 'quote-response:'||new.id||':'||new.status||':'||new.version
  FROM (SELECT id AS recipient FROM user WHERE role='admin') recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_project_created AFTER INSERT ON project
WHEN 1
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'project_created', 'projects', 'Project workspace available', 'Your project is available in the client portal.', 'project', new.id, 'project_created:'||new.id
  FROM (SELECT new.clientId AS recipient) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_project_updated AFTER UPDATE OF stage,progress,startDate,targetDate ON project
WHEN old.stage != new.stage OR old.targetDate != new.targetDate OR old.startDate != new.startDate OR abs(old.progress-new.progress)>=5 OR (old.progress!=100 AND new.progress=100)
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'project_updated', 'projects', 'Project progress updated', 'Check the delivery stage, progress, and dates in your workspace.', 'project', new.id, 'project-update:'||new.id||':'||new.stage||':'||new.progress||':'||new.startDate||':'||new.targetDate||':'||new.updatedAt
  FROM (SELECT new.clientId AS recipient) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_milestone_ready AFTER UPDATE OF status ON milestone
WHEN new.status='awaiting_approval' AND old.status!=new.status
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'milestone_ready', 'milestones', 'Milestone ready for review', 'Review the latest milestone and its shared files.', 'milestone', new.id, 'milestone-ready:'||new.id||':'||new.updatedAt
  FROM (SELECT clientId AS recipient FROM project WHERE id=new.projectId) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_milestone_added_ready AFTER INSERT ON milestone
WHEN new.status='awaiting_approval'
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'milestone_added_ready', 'milestones', 'Milestone ready for review', 'Review the latest milestone and its shared files.', 'milestone', new.id, 'milestone-ready:'||new.id||':'||new.updatedAt
  FROM (SELECT clientId AS recipient FROM project WHERE id=new.projectId) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_milestone_reviewed AFTER UPDATE OF status ON milestone
WHEN new.status in ('approved','changes_requested') AND old.status!=new.status
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'milestone_reviewed', 'milestones', 'Milestone reviewed', 'A milestone was approved or changes were requested.', 'milestone', new.id, 'milestone-review:'||new.id||':'||new.status||':'||new.updatedAt
  FROM (SELECT id AS recipient FROM user WHERE role='admin') recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_project_file AFTER INSERT ON project_file
WHEN 1
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'project_file', 'files', 'Project file shared', 'A file is available in your project workspace.', 'file', new.id, 'project_file:'||new.id
  FROM (SELECT clientId AS recipient FROM project WHERE id=new.projectId AND clientId!=new.uploadedBy) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_client_project_file AFTER INSERT ON project_file
WHEN EXISTS (SELECT 1 FROM project WHERE id=new.projectId AND clientId=new.uploadedBy)
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'client_project_file', 'files', 'Client file uploaded', 'A client added a file to a project.', 'file', new.id, 'client_project_file:'||new.id
  FROM (SELECT id AS recipient FROM user WHERE role='admin') recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_invoice_created AFTER INSERT ON invoice
WHEN new.status IN ('sent','overdue')
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'invoice_created', 'invoices', 'Invoice available', 'Review this invoice in your workspace.', 'invoice', new.id, 'invoice-issued:'||new.id
  FROM (SELECT clientId AS recipient FROM project WHERE id=new.projectId) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_invoice_issued AFTER UPDATE OF status ON invoice
WHEN old.status='draft' AND new.status IN ('sent','overdue')
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'invoice_issued', 'invoices', 'Invoice available', 'Review this invoice in your workspace.', 'invoice', new.id, 'invoice-issued:'||new.id
  FROM (SELECT clientId AS recipient FROM project WHERE id=new.projectId) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_invoice_paid AFTER UPDATE OF status ON invoice
WHEN old.status!='paid' AND new.status='paid'
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'invoice_paid', 'invoices', 'Invoice marked paid', 'The invoice status has been updated.', 'invoice', new.id, 'invoice_paid:'||new.id
  FROM (SELECT clientId AS recipient FROM project WHERE id=new.projectId) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_receipt_recorded AFTER INSERT ON quotation_payment
WHEN 1
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'receipt_recorded', 'invoices', 'Payment recorded', 'Axonill recorded a payment against an invoice.', 'invoice', (SELECT invoiceId FROM quotation_invoice WHERE id=new.conversionId), 'payment-receipt:'||new.id
  FROM (SELECT pr.clientId AS recipient FROM quotation_invoice qi JOIN invoice i ON i.id=qi.invoiceId JOIN project pr ON pr.id=i.projectId WHERE qi.id=new.conversionId) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_meeting_requested AFTER INSERT ON meeting
WHEN new.status='requested'
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'meeting_requested', 'meetings', 'Meeting requested', 'Review the client meeting request.', 'meeting', new.id, 'meeting_requested:'||new.id
  FROM (SELECT id AS recipient FROM user WHERE role='admin') recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_meeting_scheduled AFTER INSERT ON meeting
WHEN new.status='scheduled'
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'meeting_scheduled', 'meetings', 'Meeting scheduled', 'Check the date and joining details in your workspace.', 'meeting', new.id, 'meeting_scheduled:'||new.id
  FROM (SELECT new.clientId AS recipient) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_meeting_updated AFTER UPDATE OF status,scheduledAt ON meeting
WHEN old.status!=new.status OR old.scheduledAt!=new.scheduledAt
BEGIN
  INSERT OR IGNORE INTO connect_notification (userId,event,category,title,body,entity,entityId,key)
  SELECT recipient, 'meeting_updated', 'meetings', 'Meeting updated', 'Check the latest status and time in your workspace.', 'meeting', new.id, 'meeting-update:'||new.id||':'||new.status||':'||new.scheduledAt||':'||new.updatedAt
  FROM (SELECT new.clientId AS recipient) recipients
  WHERE recipient IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER connect_publish_intake_files AFTER UPDATE OF source ON lead
WHEN old.source='portal_intake_pending' AND new.source='portal_intake'
BEGIN
  INSERT OR IGNORE INTO connect_notification(userId,event,category,title,body,entity,entityId,key)
  SELECT u.id,'request_file','files','Client attached a reference file','A file was added to a project brief.',
    'request',new.id,'request-file:'||a.id FROM user u JOIN lead_attachment a ON a.leadId=new.id WHERE u.role='admin';
END;
