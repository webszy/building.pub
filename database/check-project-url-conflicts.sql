-- Read only. Reconcile both IDs manually before accepting new reviews.
-- Avoid returning submitted URLs or other private fields.
WITH owners AS (
  SELECT normalized_url, id AS project_id, NULL AS submission_id FROM projects
  UNION ALL
  SELECT normalized_url, project_id, id FROM submissions
  WHERE status = 'approved' AND project_id IS NOT NULL
)
SELECT DISTINCT a.project_id AS first_project_id, b.project_id AS second_project_id,
                a.submission_id AS first_submission_id, b.submission_id AS second_submission_id
FROM owners a JOIN owners b ON b.normalized_url = a.normalized_url AND a.project_id < b.project_id
ORDER BY first_project_id, second_project_id;
