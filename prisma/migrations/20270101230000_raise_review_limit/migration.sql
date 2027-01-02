-- A review now has room for the context of the book, an analysis and an opinion.
ALTER TABLE book_review
  DROP CONSTRAINT book_review_text_check,
  ADD CONSTRAINT book_review_text_check CHECK (char_length(text) <= 4000);
