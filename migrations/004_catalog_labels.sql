-- Refresh the original seed copy while preserving labels and descriptions edited in admin.
SELECT pg_advisory_xact_lock(823713061);

UPDATE studio_resources
SET label = 'Видеостудия eyecatcher'
WHERE id = 'main' AND label = 'Тестовая видеостудия';

UPDATE studio_services
SET description = labels.description
FROM (VALUES
  ('blog', 'авторский выпуск, обзор или экспертное видео.', 'Авторский выпуск, обзор или экспертное видео.'),
  ('podcast', 'разговорный выпуск.', 'Разговорный выпуск.'),
  ('interview', 'ведущий и гость.', 'Ведущий и гость.'),
  ('shorts', 'короткие вертикальные видео.', 'Короткие вертикальные видео.')
) AS labels(id, legacy, description)
WHERE studio_services.id = labels.id AND studio_services.resource_id = 'main'
  AND studio_services.description = 'Тестовая услуга: ' || labels.legacy;
