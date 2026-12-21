// Create a new owner account with the same features and settings as an
// existing one (same as Admin › Accounts › "New account with same features").
// No tenants, payments, statements, readings, files or staff logins are copied.
//
//   SOURCE_EMAIL=owner@dawson.example NEW_EMAIL=new@example.com NEW_PASSWORD='temporary-pass' \
//   NEW_NAME="New Residences" NEW_OWNER="Owner Name" COPY_PROPERTIES=1 \
//   npx dotenv -e .env -- npx tsx scripts/clone-account-features.ts

async function main() {
  const { prisma } = await import("@/lib/prisma");
  const { cloneAccountFeatures } = await import("@/lib/admin-clone-account");
  const need = (k: string) => {
    const v = process.env[k];
    if (!v) throw new Error(`Set ${k}`);
    return v;
  };
  const source = await prisma.account.findUnique({ where: { email: need("SOURCE_EMAIL").toLowerCase() } });
  if (!source) throw new Error("No account with SOURCE_EMAIL");
  const result = await cloneAccountFeatures(source.id, {
    name: need("NEW_NAME"),
    ownerName: need("NEW_OWNER"),
    email: need("NEW_EMAIL"),
    password: need("NEW_PASSWORD"),
    copyProperties: process.env.COPY_PROPERTIES === "1",
    lifetimeAccess: process.env.LIFETIME === "0" ? false : true,
  });
  console.log(JSON.stringify(result, null, 2));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
export {};
