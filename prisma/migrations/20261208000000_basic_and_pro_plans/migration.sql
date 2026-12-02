-- New prices: Basic ₱1,500/month (up to 50 tenants) and Pro ₱3,500/month
-- (51 tenants and up). Both include every feature.
--
-- Nobody's bill changes: accounts on the earlier ₱499 plan stay on that
-- plan row (renamed, no longer offered to new sign-ups) and keep paying
-- ₱499. The unused ₱199 Basic row is retired the same way. Nothing is
-- deleted, and running this twice changes nothing more.

UPDATE "Plan" SET "name" = 'Pro (₱499, earlier plan)', "isActive" = false WHERE "name" = 'Pro' AND "price" = 499;
UPDATE "Plan" SET "name" = 'Basic (₱199, retired)', "isActive" = false WHERE "name" = 'Basic' AND "price" = 199;

INSERT INTO "Plan" ("id", "name", "price", "maxUnits", "maxTenants", "maxProperties", "features", "isActive", "createdAt")
SELECT 'plan_basic_1500', 'Basic', 1500, -1, 50, -1,
       '{"smsReminders":true,"paymentProof":true,"publicListings":true,"maintenance":true,"contracts":true,"invoices":true,"automations":true}'::jsonb,
       true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Plan" WHERE "name" = 'Basic' AND "price" = 1500);

INSERT INTO "Plan" ("id", "name", "price", "maxUnits", "maxTenants", "maxProperties", "features", "isActive", "createdAt")
SELECT 'plan_pro_3500', 'Pro', 3500, -1, -1, -1,
       '{"smsReminders":true,"paymentProof":true,"publicListings":true,"maintenance":true,"contracts":true,"invoices":true,"automations":true}'::jsonb,
       true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Plan" WHERE "name" = 'Pro' AND "price" = 3500);
