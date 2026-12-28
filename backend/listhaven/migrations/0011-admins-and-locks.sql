-- A locked account keeps its data but cannot get in. NULL: not locked.
ALTER TABLE users ADD COLUMN locked_at INTEGER;
-- is_admin is a rank now: 1 = admin, 2 = main admin. There was only one admin so far, the account from the setup.
UPDATE users SET is_admin = 2 WHERE is_admin = 1;
