// TenantHub's Google Play app is a Trusted Web Activity: it opens this site
// full screen. Google Play doesn't allow buying a digital subscription inside
// an Android app except through Play Billing, so when the site runs inside the
// app we hide the landlord's TenantHub plan, price and payment screens.
// Landlords pay for their plan on the website instead. Tenants' rent and bill
// payments are real-world payments and are not affected.
//
// How we know we're in the app: when Android launches the app, the first page
// load has document.referrer "android-app://<package name>". We remember that
// in sessionStorage, which belongs to the app's own tab only, so Chrome tabs on
// the same phone still show everything.

export const ANDROID_PACKAGE_NAME = process.env.ANDROID_PACKAGE_NAME?.trim() || "app.tenanthub.twa";

/** Sets <html data-th-app="android"> before paint when running inside the Android app. */
export function androidAppScript(packageName: string = ANDROID_PACKAGE_NAME): string {
  const prefix = JSON.stringify(`android-app://${packageName}`);
  return `(function(){try{var k="th-app";if((document.referrer||"").indexOf(${prefix})===0){sessionStorage.setItem(k,"android")}if(sessionStorage.getItem(k)==="android"){document.documentElement.setAttribute("data-th-app","android")}}catch(e){}})();`;
}

/** Add to anything that sells or prices the TenantHub plan. */
export const HIDE_IN_APP = "th-hide-in-app";
/** Add to a note that should appear only inside the Android app. */
export const ONLY_IN_APP = "th-only-in-app";
