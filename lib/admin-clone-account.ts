// Platform admin: create a new owner account with the same features and
// settings as an existing one (e.g. a second account on the same advanced
// billing rules as a customer's). Business data — tenants, payments,
// statements, readings, files, staff logins — is never copied.
//
// Copied: plan, the advanced billing switch, account preferences, which
// optional features are on/off, account-wide checklist templates, and —
// when asked — each property's layout (rooms and their standard rent) with
// its billing setup (numbering restarts, logo and meter IDs are not copied).

import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { customDetails } from "@/lib/custom-plan-details";

export interface CloneAccountInput {
  name: string;
  ownerName: string;
  email: string;
  password: string;
  phone?: string | null;
  copyProperties?: boolean;
  lifetimeAccess?: boolean;
}

// BillingProfile columns that are settings (everything except identity,
// counters, logo and timestamps).
const PROFILE_SKIP = new Set(["id", "accountId", "propertyId", "createdAt", "updatedAt", "logoFileId", "nextStatementNumber", "nextReceiptNumber", "pettyCashLowNotifiedAt"]);

export async function cloneAccountFeatures(sourceAccountId: string, input: CloneAccountInput) {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address");
  if (input.password.length < 8) throw new Error("The password needs at least 8 characters");
  if (!input.name.trim() || !input.ownerName.trim()) throw new Error("Business name and owner name are required");
  const source = await prisma.account.findUnique({
    where: { id: sourceAccountId },
    include: {
      plan: true,
      featureSettings: true,
      properties: { include: { units: { where: { removedAt: null }, orderBy: { unitNumber: "asc" } }, billingProfile: true } },
    },
  });
  if (!source) throw new Error("Source account not found");
  if (await prisma.account.findUnique({ where: { email } })) throw new Error("That email is already registered");
  if (await prisma.user.findUnique({ where: { email } })) throw new Error("That email is already used by a staff login");
  // Sign-in checks the platform admin first, so an owner account with the
  // admin's email could never be signed into.
  if (await prisma.superAdmin.findUnique({ where: { email } })) throw new Error("That email is the platform admin login. Use a different email (e.g. name+test@gmail.com)");
  const templates = await prisma.checklistTemplate.findMany({ where: { accountId: source.id, propertyId: null, isActive: true } });
  const hashed = await bcrypt.hash(input.password, 12);

  return prisma.$transaction(async (tx) => {
    const account = await tx.account.create({
      data: {
        name: input.name.trim(),
        ownerName: input.ownerName.trim(),
        email,
        password: hashed,
        phone: input.phone?.trim() || null,
        planId: source.planId,
        isActive: true,
        lifetimeAccess: input.lifetimeAccess ?? source.lifetimeAccess,
        trialEndsAt: (input.lifetimeAccess ?? source.lifetimeAccess) ? null : source.trialEndsAt && source.trialEndsAt > new Date() ? source.trialEndsAt : new Date(Date.now() + 3 * 86_400_000),
        advancedBilling: source.advancedBilling,
        autoSendReceipts: source.autoSendReceipts,
        emailOwnerCopies: source.emailOwnerCopies,
        rentPaidAfterUse: source.rentPaidAfterUse,
        leadStatus: "converted",
        leadNotes: `Created by the platform admin with the same features as ${source.name}.`,
      },
    });
    // A custom plan belongs to one account, so the new one gets its own copy
    // (same price and limits, without the note or the setup fee).
    const custom = customDetails(source.plan);
    if (custom) {
      const { name, price, maxUnits, maxTenants, maxProperties } = source.plan;
      const features = { ...(source.plan.features as Prisma.JsonObject), custom: { ...custom, accountId: account.id, note: null, bills: {} } } as unknown as Prisma.InputJsonValue;
      const plan = await tx.plan.create({ data: { name, price, maxUnits, maxTenants, maxProperties, isActive: false, features } });
      await tx.account.update({ where: { id: account.id }, data: { planId: plan.id } });
    }
    if (source.featureSettings.length) {
      await tx.accountFeature.createMany({ data: source.featureSettings.map((f) => ({ accountId: account.id, feature: f.feature, enabled: f.enabled })) });
    }
    for (const t of templates) {
      await tx.checklistTemplate.create({ data: { accountId: account.id, propertyId: null, kind: t.kind, name: t.name, items: t.items as Prisma.InputJsonValue, createdBy: account.id } });
    }
    let properties = 0;
    let units = 0;
    if (input.copyProperties) {
      for (const p of source.properties) {
        const property = await tx.property.create({ data: { accountId: account.id, name: p.name, address: p.address, type: p.type, description: p.description } });
        properties++;
        for (const u of p.units) {
          await tx.unit.create({ data: { propertyId: property.id, unitNumber: u.unitNumber, floor: u.floor, rentAmount: u.rentAmount, depositAmount: u.depositAmount, status: "vacant", description: u.description } });
          units++;
        }
        if (p.billingProfile) {
          const settings: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(p.billingProfile)) if (!PROFILE_SKIP.has(k)) settings[k] = v === null && (k === "waterTiers" || k === "cycles") ? Prisma.DbNull : v;
          await tx.billingProfile.create({ data: { ...(settings as Prisma.BillingProfileUncheckedCreateInput), accountId: account.id, propertyId: property.id } });
        }
      }
    }
    return { account: { id: account.id, name: account.name, email: account.email }, copied: { features: source.featureSettings.length, checklistTemplates: templates.length, properties, units, advancedBilling: source.advancedBilling } };
  });
}
