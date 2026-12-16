-- SQLite cannot alter a CHECK constraint, so the table is rebuilt to allow reminder jobs.
CREATE TABLE jobs_next (
  id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL CHECK(kind IN ('solapi','barobill','remind7','remind1')),
  state TEXT NOT NULL, updated INTEGER NOT NULL, ref TEXT,
  UNIQUE(order_id,kind)
);
INSERT INTO jobs_next SELECT id,order_id,kind,state,updated,ref FROM jobs;
DROP TABLE jobs;
ALTER TABLE jobs_next RENAME TO jobs;
CREATE INDEX jobs_pending ON jobs(state,updated);
