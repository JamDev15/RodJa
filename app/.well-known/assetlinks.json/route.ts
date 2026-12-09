import { NextResponse } from "next/server";

// Digital Asset Links for the TenantHub Android app (a Trusted Web Activity).
// Android checks this file to open tenant-hub.app full screen inside the app
// with no browser bar. Set in Vercel → Environment Variables:
//   ANDROID_PACKAGE_NAME           e.g. app.tenanthub.twa
//   ANDROID_SHA256_FINGERPRINTS    comma-separated SHA-256 signing certificate
//                                  fingerprints (the upload key AND Google Play's
//                                  app signing key, from Play Console → App integrity)
export const dynamic = "force-dynamic";

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE_NAME?.trim();
  const fingerprints = (process.env.ANDROID_SHA256_FINGERPRINTS ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = pkg && fingerprints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: fingerprints } }]
    : [];
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=300" } });
}
