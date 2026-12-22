CREATE TABLE user_type (
  id   INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(100) NOT NULL
);

CREATE TABLE users (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_type_id  INTEGER NOT NULL REFERENCES user_type (id),
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE book (
  id                        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  open_library_id           VARCHAR(30) UNIQUE,
  title                     VARCHAR(255) NOT NULL,
  author                    VARCHAR(255),
  cover_url                 TEXT,
  suggested_number_of_pages INTEGER
);

CREATE TABLE reading (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users (id),
  book_id         INTEGER NOT NULL REFERENCES book (id),
  number_of_pages INTEGER NOT NULL,
  current_page    INTEGER NOT NULL DEFAULT 1,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, book_id),
  CHECK (number_of_pages > 0),
  CHECK (current_page BETWEEN 1 AND number_of_pages)
);

CREATE TABLE comment (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reading_id INTEGER NOT NULL REFERENCES reading (id),
  text       TEXT NOT NULL,
  page       INTEGER NOT NULL,
  position   NUMERIC(6,5) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (page >= 1),
  CHECK (position BETWEEN 0 AND 1)
);

CREATE TABLE report (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  comment_id INTEGER NOT NULL REFERENCES comment (id),
  user_id    INTEGER NOT NULL REFERENCES users (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (comment_id, user_id)
);

-- PostgreSQL does not index foreign keys by itself. The unique constraints above
-- already cover reading.user_id and report.comment_id.
CREATE INDEX users_user_type_id_idx ON users (user_type_id);
CREATE INDEX reading_book_id_idx ON reading (book_id);
CREATE INDEX comment_reading_id_idx ON comment (reading_id);
CREATE INDEX report_user_id_idx ON report (user_id);

-- Reference data: the application needs these types to exist before the first sign-up.
INSERT INTO user_type (name) VALUES ('admin'), ('reader'), ('demo');
