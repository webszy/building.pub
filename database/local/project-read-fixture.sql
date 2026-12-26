-- Local development fixture only.
-- Do not pass this file to `wrangler d1 execute --remote` or db:seed.
-- Apply with: pnpm exec wrangler d1 execute DB --local --file database/local/project-read-fixture.sql

DELETE FROM projects
WHERE slug = 'phase-one-ledger'
   OR slug = 'unpublished-draft'
   OR slug GLOB 'fixture-project-*';

INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description, logo_url, preview_image_url,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000001',
  'phase-one-ledger',
  'Phase One Ledger',
  'https://example.com/phase-one-ledger',
  'https://example.com/phase-one-ledger',
  'Local read-model fixture for published projects.',
  'A published project used only in the local development database.',
  'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="40"><rect width="64" height="40" fill="%234b41e1"/></svg>',
  'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="40"><rect width="64" height="40" fill="%234b41e1"/></svg>',
  'Design',
  'CLI',
  'Launched',
  1,
  1762600000,
  1762600000,
  1762600000
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000002',
  'fixture-project-02',
  'Fixture Project 02',
  'https://example.com/fixture-project-02',
  'https://example.com/fixture-project-02',
  'Local fixture project 02.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762596400,
  1762596400,
  1762596400
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000003',
  'fixture-project-03',
  'Fixture Project 03',
  'https://example.com/fixture-project-03',
  'https://example.com/fixture-project-03',
  'Local fixture project 03.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762592800,
  1762592800,
  1762592800
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000004',
  'fixture-project-04',
  'Fixture Project 04',
  'https://example.com/fixture-project-04',
  'https://example.com/fixture-project-04',
  'Local fixture project 04.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762589200,
  1762589200,
  1762589200
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000005',
  'fixture-project-05',
  'Fixture Project 05',
  'https://example.com/fixture-project-05',
  'https://example.com/fixture-project-05',
  'Local fixture project 05.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762585600,
  1762585600,
  1762585600
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000006',
  'fixture-project-06',
  'Fixture Project 06',
  'https://example.com/fixture-project-06',
  'https://example.com/fixture-project-06',
  'Local fixture project 06.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762582000,
  1762582000,
  1762582000
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000007',
  'fixture-project-07',
  'Fixture Project 07',
  'https://example.com/fixture-project-07',
  'https://example.com/fixture-project-07',
  'Local fixture project 07.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762578400,
  1762578400,
  1762578400
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000008',
  'fixture-project-08',
  'Fixture Project 08',
  'https://example.com/fixture-project-08',
  'https://example.com/fixture-project-08',
  'Local fixture project 08.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762574800,
  1762574800,
  1762574800
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000009',
  'fixture-project-09',
  'Fixture Project 09',
  'https://example.com/fixture-project-09',
  'https://example.com/fixture-project-09',
  'Local fixture project 09.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762571200,
  1762571200,
  1762571200
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000010',
  'fixture-project-10',
  'Fixture Project 10',
  'https://example.com/fixture-project-10',
  'https://example.com/fixture-project-10',
  'Local fixture project 10.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762567600,
  1762567600,
  1762567600
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000011',
  'fixture-project-11',
  'Fixture Project 11',
  'https://example.com/fixture-project-11',
  'https://example.com/fixture-project-11',
  'Local fixture project 11.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762564000,
  1762564000,
  1762564000
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000012',
  'fixture-project-12',
  'Fixture Project 12',
  'https://example.com/fixture-project-12',
  'https://example.com/fixture-project-12',
  'Local fixture project 12.',
  'Published only in the local development database.',
  'Developer Tools',
  'Web App',
  'Building',
  0,
  1762560400,
  1762560400,
  1762560400
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000013',
  'fixture-project-13',
  'Fixture Project 13',
  'https://example.com/fixture-project-13',
  'https://example.com/fixture-project-13',
  'Local fixture project 13.',
  'Published only in the local development database.',
  'Developer Tools',
  NULL,
  'Building',
  0,
  1762556800,
  1762556800,
  1762556800
);
INSERT INTO projects (
  id, slug, name, website_url, normalized_url, tagline, description,
  category, kind, stage, is_open_source, published_at, created_at, updated_at
) VALUES (
  '10000000-0000-4000-8000-000000000099',
  'unpublished-draft',
  'Unpublished Draft',
  'https://example.com/unpublished-draft',
  'https://example.com/unpublished-draft',
  'This row must stay out of the public project API.',
  'Local-only unpublished fixture.',
  'Design',
  'CLI',
  'Launched',
  1,
  NULL,
  1762600000,
  1762600000
);
