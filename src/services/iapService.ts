import type { MembershipTier } from '../store/useLayerCostStore';

export interface AppStoreProduct {
  productId: ProductId;
  tier: Exclude<MembershipTier, 'free'>;
  title: string;
  badge?: string;
  priceString: string;
  billingPeriod: 'one-time' | 'monthly' | 'annual';
  headline: string;
  features: string[];
}

/**
 * THE ONE PLACE product IDs are defined. Register exactly these in App Store Connect
 * (In-App Purchases and Subscriptions). Nothing else in the codebase may spell them out;
 * a test (productIds.test.ts) fails the build if one does. Everywhere else imports
 * PRODUCT_IDS or looks products up through APP_STORE_PRODUCTS.
 */
export const PRODUCT_IDS = {
  proLifetime: 'com.layercost3d.app.pro_lifetime',
  studioMonthly: 'com.layercost3d.app.studio_monthly',
  studioAnnual: 'com.layercost3d.app.studio_annual',
} as const;

export type ProductId = (typeof PRODUCT_IDS)[keyof typeof PRODUCT_IDS];

/** Non consumable one time unlock. */
export const IN_APP_PRODUCT_IDS: ProductId[] = [PRODUCT_IDS.proLifetime];
/** Auto renewing subscriptions (one subscription group in App Store Connect). */
export const SUBSCRIPTION_PRODUCT_IDS: ProductId[] = [
  PRODUCT_IDS.studioMonthly,
  PRODUCT_IDS.studioAnnual,
];
export const ALL_PRODUCT_IDS: ProductId[] = [...IN_APP_PRODUCT_IDS, ...SUBSCRIPTION_PRODUCT_IDS];

/** The free plan is not a store product, so it has no product ID and cannot be purchased. */
export const FREE_PLAN = {
  tier: 'free' as const,
  title: 'LayerCost Basic',
  priceString: 'Free',
  headline: 'Single-color 3D print cost calculator & basic retail markup.',
  features: [
    '1 filament slot cost calculator',
    '1 printer profile & electricity calculator',
    'Basic retail multiplier estimate',
    'Product catalog & PDF price sheets (free on every plan)',
  ],
};

/**
 * No price is written in this app. The amount on a plan card is read live from the store.
 * This text shows only while the store has not answered, and the buy button stays off then.
 */
export const PRICE_FROM_STORE = 'Price shown by the store';

export const APP_STORE_PRODUCTS: AppStoreProduct[] = [
  {
    productId: PRODUCT_IDS.proLifetime,
    tier: 'pro',
    title: 'LayerCost Pro (Lifetime)',
    badge: 'POPULAR • PAY ONCE',
    priceString: PRICE_FROM_STORE,
    billingPeriod: 'one-time',
    headline: 'Plate batch estimate, marketplace fee solver, slicer file import and 3-tier pricing.',
    features: [
      'Multi-slot filament purge and a plate batch estimate',
      'Direct .gcode & .3mf Slicer File Auto-Import',
      'Reverse Fee Calculator (Etsy + Offsite Ads, Whatnot, PalmStreet, TikTok, eBay, Shopify)',
      '3-Tier Output: Live Auction Floor, Wholesale B2B & Retail Price',
      'Unlimited Printers, Filament Spools & Hardware BOM Library',
    ],
  },
  {
    productId: PRODUCT_IDS.studioMonthly,
    tier: 'studio',
    title: 'LayerCost Studio Pass (Monthly)',
    badge: 'FULL BUSINESS SUITE',
    priceString: PRICE_FROM_STORE,
    billingPeriod: 'monthly',
    headline: 'Everything in Pro + Automated Spool Depletion, Profit Log & Listing Copy Templates.',
    features: [
      'Includes ALL LayerCost Pro features',
      'Finish a plate and take its filament off your spools, with an undo',
      'Warning when a plate needs more filament than a spool has left',
      'Plates and Sales log: record sales you confirm, with fees and cost',
      'Listing Copy Templates: Etsy 140-Char Title, Whatnot Show Note & Tags (built from your quote, no AI service)',
    ],
  },
  {
    productId: PRODUCT_IDS.studioAnnual,
    tier: 'studio',
    title: 'LayerCost Studio Pass (Annual)',
    badge: 'YEARLY',
    priceString: PRICE_FROM_STORE,
    billingPeriod: 'annual',
    headline: 'A full year of Studio Pass for active 3D print sellers.',
    features: [
      'Includes ALL LayerCost Pro & Studio Pass features',
      'Full year of Profit Log + Listing Copy Templates',
    ],
  },
];

export function isProductId(value: string): value is ProductId {
  return (ALL_PRODUCT_IDS as string[]).includes(value);
}

export function tierForProductId(productId: string): MembershipTier {
  const product = APP_STORE_PRODUCTS.find((p) => p.productId === productId);
  return product ? product.tier : 'free';
}

/** Highest tier among the products a user owns. Studio beats Pro beats free. */
export function resolveTier(ownedProductIds: readonly string[]): MembershipTier {
  let tier: MembershipTier = 'free';
  for (const id of ownedProductIds) {
    const t = tierForProductId(id);
    if (t === 'studio') return 'studio';
    if (t === 'pro') tier = 'pro';
  }
  return tier;
}

/** The slice of a StoreKit purchase this app reads. Matches expo-iap's Purchase fields. */
export interface PurchaseLike {
  productId: string;
  purchaseState?: string;
  expirationDateIOS?: number | null;
  /** Google Play: payment failed and the subscription is on hold. */
  isSuspendedAndroid?: boolean | null;
}

/**
 * Which of our products a list of store purchases actually entitles the user to right now.
 * Pending purchases (Ask to Buy) and expired subscriptions do not count.
 */
export function ownedProductIds(purchases: readonly PurchaseLike[], nowMs: number): ProductId[] {
  const owned = new Set<ProductId>();
  for (const p of purchases) {
    if (!isProductId(p.productId)) continue;
    if (p.purchaseState !== undefined && p.purchaseState !== 'purchased') continue;
    const isSub = (SUBSCRIPTION_PRODUCT_IDS as string[]).includes(p.productId);
    if (p.isSuspendedAndroid === true) continue;
    if (isSub && typeof p.expirationDateIOS === 'number' && p.expirationDateIOS <= nowMs) continue;
    owned.add(p.productId);
  }
  return [...owned];
}

/** Android shows Google Play wording; everywhere else the original Apple wording. */
export function forStore<T>(apple: T, google: T): T {
  return storePlatform() === 'android' ? google : apple;
}

export const GOOGLE_PLAY_WORDING = {
  disclosure:
    'Payment will be charged to your Google Play account at the confirmation of purchase. Subscriptions automatically renew unless canceled before the end of the current period. You can manage and cancel your subscriptions in Google Play under Payments & subscriptions.',
  privacyPurchases:
    'All payment transactions and subscription management are processed securely by Google via Google Play Billing. LayerCost 3D never receives or stores your credit card or Google account billing details.',
  license:
    'LayerCost 3D grants you a personal, non-transferable license to use the application on any Android or compatible device that you own or control, subject to the Google Play Terms of Service.',
  cancel: 'You may cancel auto-renewal at any time in Google Play under Payments & subscriptions.',
};

export const APPLE_SUBSCRIPTION_DISCLOSURE = forStore(
  'Payment will be charged to your Apple ID account at the confirmation of purchase. Subscriptions automatically renew unless canceled at least 24 hours before the end of the current period. You can manage and cancel your subscriptions in your App Store Account Settings after purchase.',
  GOOGLE_PLAY_WORDING.disclosure
);

export const PRIVACY_POLICY_TEXT = `LayerCost 3D Privacy Policy (Effective December 2026)

1. Local-First Data Storage:
LayerCost 3D stores your printer profiles, filament spool inventory, product catalog, and profit ledger locally on your device. We do not sell, rent, or share your business or pricing data with third parties.

2. Files you open (.3mf, .gcode, .stl):
These files are read on your device only. Your models and sliced files are never uploaded. LayerCost keeps the numbers it reads, not the file.

3. Printer connection (Moonraker):
If you enter a printer address, LayerCost reads job information from that printer on your local network. It is read only and nothing goes to us or to any server on the internet. The connection uses plain HTTP, which is not encrypted, so anyone on the same network could read it. If you enter a printer API key, it is held in memory only while the printer history screen is open and is never saved. It is sent to the printer over that plain HTTP connection, so use this only on a network you trust. If you type an address that starts with https, LayerCost still connects over plain HTTP and says so on the screen.

4. Backups:
A backup is a file you create and save yourself. LayerCost does not send it anywhere. It does not contain your purchase or trial status.

5. Studio trial:
The 30 day Studio trial is recorded on this device only. Deleting the app or changing the clock may reset it, and LayerCost has no server that could tell.

6. Permissions:
LayerCost does not use your camera or ask for access to your photos or storage. Files are opened with the system file picker.

7. Source links:
Some screens show links to public pages, such as the Open Filament Database and maker help pages. A link opens only when you tap it, in your browser. That site can see your visit. LayerCost sends it nothing from your shop.

8. In-App Purchases:
${forStore('All payment transactions and subscription management are processed securely by Apple via StoreKit / App Store. LayerCost 3D never receives or stores your credit card or Apple ID billing details.', GOOGLE_PLAY_WORDING.privacyPurchases)}`;

export const TERMS_OF_USE_TEXT = `LayerCost 3D Terms of Use & EULA (Effective December 2026)

1. License:
${forStore('LayerCost 3D grants you a personal, non-transferable license to use the application on any Apple-branded or compatible device that you own or control, subject to the Apple Standard End User License Agreement (EULA).', GOOGLE_PLAY_WORDING.license)}

2. Subscriptions & Pro Unlock:
• LayerCost Pro is a one-time non-consumable lifetime unlock of the plate batch estimate, slicer file import, 3-tier pricing and unlimited printers and spools. The product catalog and PDF price sheets are free on every plan.
• LayerCost Studio Pass is an optional auto-renewing subscription that unlocks automated spool inventory depletion, profit log tracking, and listing copy templates. ${forStore('You may cancel auto-renewal at any time in your device\'s App Store Settings.', GOOGLE_PLAY_WORDING.cancel)}

3. Pricing Estimates Disclaimer:
LayerCost 3D provides cost and marketplace fee calculations based on user-supplied parameters and published platform fee schedules. Always verify final shipping labels and tax obligations for your jurisdiction.`;


// ---------------------------------------------------------------------------
// Store access (StoreKit 2 through expo-iap). Everything below touches the App Store.
// expo-iap is loaded lazily so this file imports cleanly in Node (tests) and in
// builds that do not include the native module (Expo Go).
// ---------------------------------------------------------------------------

export type StoreUnavailableReason =
  | 'unsupported_platform'
  | 'module_missing'
  | 'connection_failed'
  | 'no_products';

export type StoreConnectResult =
  | { ok: true }
  | { ok: false; reason: StoreUnavailableReason; detail?: string };

export interface StoreProductInfo {
  displayPrice: string;
}

type IapModule = typeof import('expo-iap');

let iapModule: IapModule | null | undefined;

/** 'ios' or 'android' where a store exists, otherwise null (web, Node). */
function storePlatform(): 'ios' | 'android' | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Platform } = require('react-native') as typeof import('react-native');
    return Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : null;
  } catch {
    return null;
  }
}

function loadIap(): IapModule | null {
  if (iapModule !== undefined) return iapModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    iapModule = require('expo-iap') as IapModule;
  } catch {
    iapModule = null;
  }
  return iapModule;
}

export function describeGooglePlayIssue(reason: StoreUnavailableReason, detail?: string): string {
  switch (reason) {
    case 'unsupported_platform':
      return 'Purchases are only available in the LayerCost 3D mobile app. Nothing can be bought or restored from here.';
    case 'module_missing':
      return 'This build does not include the Google Play purchase module, so you cannot buy or restore. Until then you stay on the Free plan.';
    case 'connection_failed':
      return `Google Play could not be reached, so buying and Restore Purchases are unavailable right now. Your plan stays as Google Play last confirmed it.${detail ? ` (${detail})` : ''}`;
    case 'no_products':
      return 'Google Play did not return the LayerCost 3D products. Buying is turned off until they load.';
  }
}

/** Plain language explanation for the paywall. Never claims a purchase worked when it did not. */
export function describeStoreIssue(reason: StoreUnavailableReason, detail?: string): string {
  if (storePlatform() === 'android') return describeGooglePlayIssue(reason, detail);
  switch (reason) {
    case 'unsupported_platform':
      return 'Purchases are only available in the LayerCost 3D app for iPhone and iPad. Nothing can be bought or restored from here.';
    case 'module_missing':
      return 'This build does not include the App Store purchase module (for example Expo Go). Use a development build or a TestFlight build to buy or restore. Until then you stay on the Free plan.';
    case 'connection_failed':
      return `The App Store could not be reached, so buying and Restore Purchases are unavailable right now. Your plan stays as the App Store last confirmed it.${detail ? ` (${detail})` : ''}`;
    case 'no_products':
      return 'The App Store did not return the LayerCost 3D products. In a development build this is expected until the products exist in App Store Connect and you are signed in with a Sandbox or StoreKit test account. Buying is turned off until they load.';
  }
}

export async function connectStore(): Promise<StoreConnectResult> {
  if (!storePlatform()) return { ok: false, reason: 'unsupported_platform' };
  const iap = loadIap();
  if (!iap) return { ok: false, reason: 'module_missing' };
  try {
    const connected = await iap.initConnection();
    if (!connected) return { ok: false, reason: 'connection_failed' };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: 'connection_failed',
      detail: err instanceof Error ? err.message : undefined,
    };
  }
}

export async function disconnectStore(): Promise<void> {
  const iap = loadIap();
  if (!iap) return;
  try {
    await iap.endConnection();
  } catch {
    // nothing useful to do
  }
}

/**
 * Google Play will not start a subscription without an offer token from the product it
 * returned. Tokens are remembered here from the last product fetch.
 */
const androidOfferTokens: Partial<Record<ProductId, string>> = {};

/**
 * The base plan's own offer (no offer id) is the listed price, which is what iOS sells.
 * Falls back to the first offer that has a token.
 */
export function pickAndroidOfferToken(
  offers: ReadonlyArray<{ id?: string | null; offerTokenAndroid?: string | null; basePlanIdAndroid?: string | null }>
): string | null {
  const usable = offers.filter((o) => o.offerTokenAndroid);
  const base = usable.find((o) => !o.id || o.id === o.basePlanIdAndroid);
  return (base ?? usable[0])?.offerTokenAndroid ?? null;
}

/** Localized prices straight from the App Store. Products the store does not know are absent. */
export async function fetchStoreProducts(): Promise<Partial<Record<ProductId, StoreProductInfo>>> {
  const iap = loadIap();
  if (!iap) return {};
  const found: Partial<Record<ProductId, StoreProductInfo>> = {};
  const [inApp, subs] = await Promise.all([
    iap.fetchProducts({ skus: IN_APP_PRODUCT_IDS, type: 'in-app' }),
    iap.fetchProducts({ skus: SUBSCRIPTION_PRODUCT_IDS, type: 'subs' }),
  ]);
  for (const list of [inApp, subs]) {
    for (const item of list ?? []) {
      if (!isProductId(item.id)) continue;
      found[item.id] = { displayPrice: item.displayPrice };
      if (item.platform === 'android' && item.type === 'subs') {
        const token = pickAndroidOfferToken(item.subscriptionOffers ?? []);
        if (token) androidOfferTokens[item.id] = token;
      }
    }
  }
  return found;
}

/** What the App Store says this Apple ID owns right now. Throws if the store cannot answer. */
export async function readOwnedProductIds(): Promise<ProductId[]> {
  const iap = loadIap();
  if (!iap) throw new Error('Store module unavailable');
  const purchases = await iap.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
  return ownedProductIds(purchases, Date.now());
}

/** Starts the store's purchase sheet. The outcome arrives through subscribeToPurchaseEvents. */
export async function startPurchase(productId: ProductId): Promise<void> {
  const iap = loadIap();
  if (!iap) throw new Error('Store module unavailable');
  const isSub = (SUBSCRIPTION_PRODUCT_IDS as string[]).includes(productId);
  if (isSub) {
    if (storePlatform() === 'android') {
      if (!androidOfferTokens[productId]) await fetchStoreProducts();
      const offerToken = androidOfferTokens[productId];
      if (!offerToken) throw new Error('This subscription is not available right now.');
      await iap.requestPurchase({
        type: 'subs',
        request: { google: { skus: [productId], subscriptionOffers: [{ sku: productId, offerToken }] } },
      });
    } else {
      await iap.requestPurchase({ type: 'subs', request: { apple: { sku: productId } } });
    }
  } else {
    await iap.requestPurchase({
      type: 'in-app',
      request: { apple: { sku: productId }, google: { skus: [productId] } },
    });
  }
}

/** Asks the App Store to sync this Apple ID's purchases, then returns what is owned. */
export async function restoreOwnedProductIds(): Promise<ProductId[]> {
  const iap = loadIap();
  if (!iap) throw new Error('Store module unavailable');
  await iap.restorePurchases();
  return readOwnedProductIds();
}

export interface PurchaseEvents {
  /** A purchase the store confirmed for one of our products, already finished with Apple. */
  onPurchased: (productId: ProductId) => void;
  /** A purchase waiting on approval (Ask to Buy). Nothing is unlocked yet. */
  onPending: (productId: ProductId) => void;
  onCancelled: () => void;
  onError: (message: string) => void;
}

export function subscribeToPurchaseEvents(events: PurchaseEvents): () => void {
  const iap = loadIap();
  if (!iap) return () => undefined;
  const updated = iap.purchaseUpdatedListener(async (purchase) => {
    if (!isProductId(purchase.productId)) return;
    if (purchase.purchaseState === 'pending') {
      events.onPending(purchase.productId);
      return;
    }
    if (purchase.purchaseState !== 'purchased') return;
    try {
      await iap.finishTransaction({ purchase, isConsumable: false });
      events.onPurchased(purchase.productId);
    } catch (err) {
      events.onError(err instanceof Error ? err.message : 'Could not finish the transaction.');
    }
  });
  const failed = iap.purchaseErrorListener((error) => {
    if (error.code === iap.ErrorCode.UserCancelled) {
      events.onCancelled();
      return;
    }
    events.onError(error.message || 'The purchase did not complete.');
  });
  return () => {
    updated.remove();
    failed.remove();
  };
}

/**
 * Where a person types a store offer code, such as a trial code. The store handles the code and
 * the plan then arrives through the normal ownership check, so this never grants anything itself.
 * Creating the offer itself is a store console step and is not done by the app.
 */
export const STORE_REDEEM_URL = forStore('https://apps.apple.com/redeem', 'https://play.google.com/redeem');
