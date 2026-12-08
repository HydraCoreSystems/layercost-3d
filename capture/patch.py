# Screenshot build only, run on the CI checkout. Never part of the shipped bundle.
# Stands in for Google Play (Studio on first check, Free after the app is resumed, listed prices)
# and fills the sample quote's four AMS slots.
def patch(path, old, new):
    s = open(path).read()
    assert s.count(old) == 1, (path, old)
    open(path, 'w').write(s.replace(old, new))

p = 'src/services/iapService.ts'
patch(p, "export async function connectStore(): Promise<StoreConnectResult> {\n",
      "export async function connectStore(): Promise<StoreConnectResult> {\n  return { ok: true };\n")
patch(p, "Promise<Partial<Record<ProductId, StoreProductInfo>>> {\n",
      "Promise<Partial<Record<ProductId, StoreProductInfo>>> {\n  return { [PRODUCT_IDS.proLifetime]: { displayPrice: '$8.99' }, [PRODUCT_IDS.studioMonthly]: { displayPrice: '$3.99' }, [PRODUCT_IDS.studioAnnual]: { displayPrice: '$29.99' } };\n")
patch(p, "export async function readOwnedProductIds(): Promise<ProductId[]> {\n",
      "let captureLaunch: number | null = null;\nexport async function readOwnedProductIds(): Promise<ProductId[]> {\n  if (captureLaunch === null) { const kv = require('expo-sqlite/kv-store').default; captureLaunch = Number(kv.getItemSync('capture_launch') || 0); kv.setItemSync('capture_launch', String(captureLaunch + 1)); }\n  return captureLaunch === 0 ? [] : [PRODUCT_IDS.studioMonthly];\n")
slot = "    {{\n      slotIndex: {},\n      spoolId: '{}',\n      modelGramsPerUnit: {},\n      supportGramsPerUnit: 0,\n      purgeGramsPerPlate: {},\n    }},\n"
patch('src/store/useLayerCostStore.ts', "      purgeGramsPerPlate: 22,\n    },\n  ],\n",
      "      purgeGramsPerPlate: 22,\n    },\n" + slot.format(3, 'spool-sunlu-silk-gold', 6, 16) + slot.format(4, 'spool-bambu-matte-charcoal', 4, 14) + "  ],\n")
