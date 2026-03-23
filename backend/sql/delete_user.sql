-- related rows - chats, game, session, users_medals

DELETE FROM chats where user_id = :uid;
DELETE FROM game where user_id = :uid;
DELETE FROM session where user_id = :uid;
DELETE FROM users_medals where user_id = :uid;
DELETE FROM "user" where id = :uid;