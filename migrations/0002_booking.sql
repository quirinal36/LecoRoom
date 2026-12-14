CREATE TABLE quotes (
  id TEXT PRIMARY KEY NOT NULL, created INTEGER NOT NULL, owner TEXT, guest_hash TEXT,
  snapshot TEXT NOT NULL CHECK(json_valid(snapshot)), mail_state TEXT, mail_ref TEXT,
  CHECK (owner IS NOT NULL OR guest_hash IS NOT NULL)
);
CREATE INDEX quotes_owner ON quotes(owner, created);

CREATE TABLE orders (
  id TEXT PRIMARY KEY NOT NULL, owner TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('held','confirming','confirmed','cancel_requested','cancelled','failed','expired')),
  quote_id TEXT REFERENCES quotes(id), lines TEXT NOT NULL CHECK(json_valid(lines)),
  amount INTEGER NOT NULL CHECK(amount > 0), contact TEXT NOT NULL, mobile TEXT NOT NULL,
  proof TEXT NOT NULL CHECK(proof IN ('card','invoice','expense','income')), invoice TEXT,
  payment_key TEXT UNIQUE, receipt TEXT, paid_at INTEGER, demo INTEGER NOT NULL,
  CHECK(proof <> 'invoice' OR invoice IS NOT NULL)
);
CREATE INDEX orders_owner ON orders(owner, created);
CREATE INDEX orders_expiry ON orders(status, expires);
-- A row represents either a reservation or an internal closure, never both.
CREATE TABLE slots (
  day TEXT NOT NULL, room TEXT NOT NULL CHECK(room IN ('A','B')),
  period TEXT NOT NULL CHECK(period IN ('night','day','evening')),
  order_id TEXT REFERENCES orders(id), blocked_by TEXT,
  PRIMARY KEY(day,room,period),
  CHECK((order_id IS NULL) <> (blocked_by IS NULL))
);
CREATE INDEX slots_order ON slots(order_id);
CREATE TRIGGER release_slots AFTER UPDATE OF status ON orders
WHEN NEW.status IN ('expired','failed','cancelled') BEGIN
  DELETE FROM slots WHERE order_id=NEW.id;
END;

CREATE TABLE jobs (
  id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL CHECK(kind IN ('solapi','barobill')),
  state TEXT NOT NULL, updated INTEGER NOT NULL, ref TEXT,
  UNIQUE(order_id,kind)
);
CREATE INDEX jobs_pending ON jobs(state,updated);
CREATE TABLE limits (id TEXT PRIMARY KEY NOT NULL, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
