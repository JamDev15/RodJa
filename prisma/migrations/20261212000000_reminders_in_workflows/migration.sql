-- Automations can be about one bill (rent, electric, water, other); existing ones stay "all".
ALTER TABLE "Automation" ADD COLUMN IF NOT EXISTS "billType" TEXT NOT NULL DEFAULT 'all';

-- On/off switches for the two built-in reminder schedules (both stay on, as before).
ALTER TABLE "ReminderConfig" ADD COLUMN IF NOT EXISTS "enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ReminderConfig" ADD COLUMN IF NOT EXISTS "billRemindersEnabled" BOOLEAN NOT NULL DEFAULT true;

-- Electricity receipt reminders on/off per property (on, as before).
ALTER TABLE "BillingProfile" ADD COLUMN IF NOT EXISTS "vecoRemindersEnabled" BOOLEAN NOT NULL DEFAULT true;
