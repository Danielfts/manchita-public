/* Medal names for chapters of story 1 in order (1 through 10)
Explorador Novato
Trazador de rutas
Caminante estratégico
Cartógrafo resiliente
Explorador en Comunidad
Líder de equipo
Bestia del pantano
Selector de rutas
Explorador Visionario
Las llaves de la ciudad
Ensayista maestro
Pase de Frontera
*/
insert into medal (name, chapter_id, icon) values
('Explorador Novato', (SELECT id FROM chapter WHERE story = 1 AND index = 1), 'Ins-01.png'),
('Trazador de rutas', (SELECT id FROM chapter WHERE story = 1 AND index = 2), 'Ins-02.png'),
('Caminante estratégico', (SELECT id FROM chapter WHERE story = 1 AND index = 3), 'Ins-03.png'),
('Cartógrafo resiliente', (SELECT id FROM chapter WHERE story = 1 AND index = 4), 'Ins-04.png'),
('Explorador en Comunidad', (SELECT id FROM chapter WHERE story = 1 AND index = 5), 'Ins-05.png'),
('Líder de equipo', (SELECT id FROM chapter WHERE story = 1 AND index = 6), 'Ins-06.png'),
('Bestia del pantano', (SELECT id FROM chapter WHERE story = 1 AND index = 7), 'Ins-07.png'),
('Selector de rutas', (SELECT id FROM chapter WHERE story = 1 AND index = 8), 'Ins-08.png'),
('Explorador Visionario', (SELECT id FROM chapter WHERE story = 1 AND index = 9), 'Ins-09.png'),
('Las llaves de la ciudad', (SELECT id FROM chapter WHERE story = 1 AND index = 10), 'Ins-10.png');