-- JSON: colour, own letters and a small picture. Everyone starts with a colour of their own, as far as there are enough.
ALTER TABLE users ADD COLUMN avatar TEXT;
UPDATE users SET avatar = json_object('color', json_extract('["red","orange","yellow","green","teal","blue","purple","grey"]', '$[' || ((
  SELECT COUNT(*) FROM users u WHERE u.password_hash IS NOT NULL AND (u.created_at, u.id) < (users.created_at, users.id)
) % 8) || ']')) WHERE password_hash IS NOT NULL;
