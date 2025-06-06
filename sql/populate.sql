-- Insert a test user
INSERT INTO "user" (ldap_username, given_name, last_name, email, password, semester, program)
VALUES ('jdoe', 'John', 'Doe', 'john.doe@example.com', '$2b$10$o0NXnIYyxe6xDZ.P.L0qH.Brj8XpVXGcvhslSXDy7ZN11I7ceTMkK', 9, 'ISIS'),
  ('jperez', 'Juan', 'Perez', 'juan.perez@example.com', '$2b$10$o0NXnIYyxe6xDZ.P.L0qH.Brj8XpVXGcvhslSXDy7ZN11I7ceTMkK', 8, 'DISEÑO');

-- Insert test medals
INSERT INTO "medal" (name) VALUES
('Medalla de oro'),
('Medalla de bronce'),
('Medalla de plata'),
('Medalla de chocolate'),
('Medalla de galleta')
;



-- Get the user ID for chat insertions
WITH user_data AS (SELECT id
         FROM "user"
         WHERE ldap_username = 'jdoe')
-- Insert 5 chat entries
INSERT
INTO chats (name, user_id)
SELECT chat_name, user_data.id
FROM user_data
    CROSS JOIN (VALUES ('Chat 1'),
        ('Chat 2'),
        ('Chat 3'),
        ('Chat 4'),
        ('Chat 5')) AS chat_names(chat_name);

WITH user_data AS (SELECT id
         FROM "user"
         WHERE ldap_username = 'jperez')
-- Insert 5 chat entries
INSERT
INTO chats (name, user_id)
SELECT chat_name, user_data.id
FROM user_data
    CROSS JOIN (VALUES ('Chat de jperez')) AS chat_names(chat_name);

-- Insert user-medal relationships
WITH user_medal_data AS (
  SELECT u.id as user_id, m.id as medal_id
  FROM "user" u
  CROSS JOIN "medal" m
  WHERE u.ldap_username = 'jdoe' 
    AND m.name IN ('Medalla de oro', 'Medalla de plata', 'Medalla de chocolate')
)
INSERT INTO users_medals (user_id, medal_id)
SELECT user_id, medal_id FROM user_medal_data;

WITH user_medal_data AS (
  SELECT u.id as user_id, m.id as medal_id
  FROM "user" u
  CROSS JOIN "medal" m
  WHERE u.ldap_username = 'jperez' 
    AND m.name IN ('Medalla de bronce', 'Medalla de galleta')
)
INSERT INTO users_medals (user_id, medal_id)
SELECT user_id, medal_id FROM user_medal_data;