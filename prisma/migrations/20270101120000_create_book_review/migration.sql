CREATE TYPE review_status AS ENUM ('pending', 'ready', 'unavailable', 'hidden');

CREATE TABLE book_review (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  book_id         INTEGER NOT NULL UNIQUE REFERENCES book (id),
  status          review_status NOT NULL DEFAULT 'pending',
  text            TEXT,
  llm_model       VARCHAR(100),
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (char_length(text) <= 1500),
  CHECK (status <> 'ready' OR text IS NOT NULL)
);

-- The books that are already in the catalog get a review like the new ones.
INSERT INTO book_review (book_id) SELECT id FROM book ORDER BY id;
