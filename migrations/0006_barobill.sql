-- Bind the operation to the mode at payment. Older unbound jobs require review.
ALTER TABLE jobs ADD COLUMN invoice_mode TEXT;
ALTER TABLE jobs ADD COLUMN due_at INTEGER;
ALTER TABLE jobs ADD COLUMN barobill_state INTEGER;
ALTER TABLE jobs ADD COLUMN nts_state INTEGER;
ALTER TABLE jobs ADD COLUMN nts_key TEXT;
ALTER TABLE jobs ADD COLUMN nts_result TEXT;
ALTER TABLE jobs ADD COLUMN checked_at INTEGER;
CREATE INDEX jobs_invoice_poll ON jobs(kind,state,checked_at) WHERE kind='barobill';
