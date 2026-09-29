-- Insert a test user
INSERT INTO "user" (ldap_username, given_name, last_name, email, password, semester, program)
VALUES ('rf.manrique', 'ruben francisco', 'manrique', 'rf.manrique@example.com', '$2b$10$1n1y3j4Hw0bv03mxYyciueQHeU2fUTOWmSgSfuJiYb8va63xU6EYK', 9, 'ISIS'),
       ('d.trivino', 'daniel', 'triviño', 'd.trivino@example.com', '$2b$10$1n1y3j4Hw0bv03mxYyciueQHeU2fUTOWmSgSfuJiYb8va63xU6EYK', 9, 'ISIS'),
  ('e.becerra1', 'edier', 'becerra', 'e.becerra@example.com', '$2b$10$1n1y3j4Hw0bv03mxYyciueQHeU2fUTOWmSgSfuJiYb8va63xU6EYK', 8, 'DISEÑO');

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
         WHERE ldap_username = 'rf.manrique')
INSERT
INTO chats (name, user_id)
SELECT chat_name, user_data.id
FROM user_data
    CROSS JOIN (VALUES ('Chat 1')
        ) AS chat_names(chat_name);

WITH user_data AS (SELECT id
         FROM "user"
         WHERE ldap_username = 'e.becerra')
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
  WHERE u.ldap_username = 'rf.manrique'
    AND m.name IN ('Medalla de oro', 'Medalla de plata', 'Medalla de chocolate')
)
INSERT INTO users_medals (user_id, medal_id)
SELECT user_id, medal_id FROM user_medal_data;

WITH user_medal_data AS (
  SELECT u.id as user_id, m.id as medal_id
  FROM "user" u
  CROSS JOIN "medal" m
  WHERE u.ldap_username = 'e.becerra'
    AND m.name IN ('Medalla de bronce', 'Medalla de galleta')
)
INSERT INTO users_medals (user_id, medal_id)
SELECT user_id, medal_id FROM user_medal_data;

-- Chapters
INSERT INTO chapter (index, title, subtitle, short_title, image) VALUES 
  (1, 'inicio de la aventura', null, 'inicio', 'landscape01.png'),
  (2, 'cruce de senderos', 'escoge tu modalidad de travesía', 'senderos', 'landscape02.png'),
  (3, 'clima cambiante', 'el arte de adaptarse', 'clima', 'landscape03.png'),
  (4, 'mirador de mapeo', null, 'mirador', 'landscape04.png'),
  (5, 'encuentro en el refugio', 'compañeros de ruta', 'refugio', 'landscape05.png'),
  (6, 'el pantano de la inacción', 'prepararse para seguir', 'pantano', 'landscape06.png'),
  (7, 'elección de rumbo', 'rutas y premisas', 'rumbo', 'landscape07.png'),
  (8, 'el poblado de las decisiones', 'ayuda para cruzar la frontera', 'poblado', 'landscape08.png'),
  (9, 'ensayo de travesía', null, 'ensayo', 'landscape09.png'),
  (10, 'paso fronterizo', 'control del proyecto', 'frontera', 'landscape10.png');