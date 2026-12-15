CREATE TABLE IF NOT EXISTS space_tour (
    room TEXT PRIMARY KEY CHECK (room = '301'),
    content TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
