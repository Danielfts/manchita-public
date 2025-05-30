-- Insert a test user
INSERT INTO "user" (ldap_username, given_name, last_name, password)
VALUES ('jdoe', 'John', 'Doe', '$2b$10$o0NXnIYyxe6xDZ.P.L0qH.Brj8XpVXGcvhslSXDy7ZN11I7ceTMkK'),
       ('jperez', 'Juan', 'Perez', '$2b$10$o0NXnIYyxe6xDZ.P.L0qH.Brj8XpVXGcvhslSXDy7ZN11I7ceTMkK');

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