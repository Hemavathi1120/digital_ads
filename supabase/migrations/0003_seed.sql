-- DATAI2I Seed Data: Roles, Departments, and Full Service Catalogue

insert into public.roles (key, name, description, permissions) values
  ('sme', 'SME Administrator', 'Central administration, user provisioning, forwarding & agency analytics', '{"manage_users": true, "manage_services": true, "forward_client": true}'::jsonb),
  ('art_director', 'Art Director', 'Client onboarding, project creation, ownership assignment & creative QC', '{"manage_clients": true, "create_projects": true, "review_deliverables": true}'::jsonb),
  ('team_member', 'Team Member', 'Project marketplace claiming, production, assets, prompts & submissions', '{"claim_projects": true, "submit_deliverables": true}'::jsonb),
  ('client', 'Client', 'Invitation-only portal for overview, approved previews, feedback & final approval', '{"approve_deliverables": true}'::jsonb)
on conflict (key) do nothing;

insert into public.departments (key, name, description) values
  ('content_creator', 'Content Creator', 'Visual design, brand identity, photography, motion, video & copywriting'),
  ('web_developer', 'Web Developer', 'Websites, web apps, dashboards, CRM, automation & deployment'),
  ('marketing', 'Marketing', 'Performance ads, social growth, SEO, lead generation & analytics')
on conflict (key) do nothing;

-- Content Creator services
insert into public.services (department_key, name, description, sort_order) values
  ('content_creator', 'Graphic design', 'Campaign visuals, print collateral, and brand graphics', 1),
  ('content_creator', 'Logo design', 'Primary logos, monograms, and responsive mark systems', 2),
  ('content_creator', 'AI image generation', 'Art-directed AI imagery and concept exploration', 3),
  ('content_creator', 'Product photography', 'Studio and lifestyle product shoots & retouching', 4),
  ('content_creator', 'Promotional videos', 'Brand launch films, reels, and commercial edits', 5),
  ('content_creator', 'AI influencer advertisements', 'AI spokesperson and synthetic UGC video ads', 6),
  ('content_creator', 'Logo animations', 'Animated stings, intros, and Lottie brand marks', 7),
  ('content_creator', 'Motion graphics', '2D/3D explainer sequences and social motion systems', 8),
  ('content_creator', 'Social media content', 'Carousels, short-form video kits, and feed templates', 9),
  ('content_creator', 'Copywriting', 'Conversion headlines, brand voice, and campaign copy', 10),
  ('content_creator', 'Brochures', 'Print and digital corporate/product brochures', 11),
  ('content_creator', 'Catalogues', 'Structured multi-page product and lookbook catalogues', 12),
  ('content_creator', 'Voiceovers', 'Commercial narration and multilingual voice production', 13),
  ('content_creator', 'Brand identity', 'Complete visual systems, typography, and brand books', 14),
-- Web Developer services
  ('web_developer', 'Website development', 'Marketing and corporate websites built for speed', 15),
  ('web_developer', 'Web applications', 'Full-stack interactive web applications', 16),
  ('web_developer', 'E-commerce', 'High-converting online storefronts and checkout flows', 17),
  ('web_developer', 'Landing pages', 'Campaign-specific conversion landing pages', 18),
  ('web_developer', 'UI/UX', 'Design systems, wireframes, and interactive prototypes', 19),
  ('web_developer', 'Custom software', 'Tailored internal tools and operational software', 20),
  ('web_developer', 'Dashboards', 'Real-time analytics and executive reporting portals', 21),
  ('web_developer', 'CRM', 'Customer pipelines, contact management, and automation', 22),
  ('web_developer', 'Business management systems', 'End-to-end ERP and agency operations suites', 23),
  ('web_developer', 'AI chatbots', 'Domain-trained support and lead-qualification assistants', 24),
  ('web_developer', 'Workflow automation', 'Cross-app webhook and operational process pipelines', 25),
  ('web_developer', 'API integration', 'Third-party REST/GraphQL and payment integrations', 26),
  ('web_developer', 'Hosting', 'Managed cloud hosting, DNS, and SSL provisioning', 27),
  ('web_developer', 'Deployment', 'CI/CD pipelines, preview environments, and production releases', 28),
  ('web_developer', 'Maintenance', 'Security updates, uptime monitoring, and retainers', 29),
-- Marketing services
  ('marketing', 'Digital marketing', 'Integrated multi-channel digital growth strategy', 30),
  ('marketing', 'Social media management', 'Editorial calendars, community care, and publishing', 31),
  ('marketing', 'Meta advertising', 'Instagram & Facebook paid acquisition funnels', 32),
  ('marketing', 'Google advertising', 'Search, Display, YouTube, and Performance Max campaigns', 33),
  ('marketing', 'WhatsApp marketing', 'Broadcast automation, retention flows, and catalog messaging', 34),
  ('marketing', 'Email marketing', 'Lifecycle sequences, newsletters, and segmentation', 35),
  ('marketing', 'Lead generation', 'B2B/B2C funnel capture and qualification programs', 36),
  ('marketing', 'SEO', 'Technical SEO, on-page optimization, and authority growth', 37),
  ('marketing', 'Google Business Profile management', 'Local map pack optimization and review velocity', 38),
  ('marketing', 'Campaign management', 'End-to-end seasonal and product launch execution', 39),
  ('marketing', 'Content strategy', 'Editorial pillars, messaging architecture, and distribution', 40),
  ('marketing', 'Competitor analysis', 'Market benchmarking, ad intelligence, and positioning', 41),
  ('marketing', 'Performance reporting', 'Attribution modeling and KPI executive reporting', 42)
on conflict (department_key, name) do nothing;

