-- The display name of a signed-in person, so it follows the account rather than the browser.
-- Null until they type one: a rolled placeholder ("Jazzy Quokka") is never stored.
ALTER TABLE users ADD COLUMN name TEXT;
