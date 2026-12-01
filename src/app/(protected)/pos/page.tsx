import { PosView } from "@/components/pos/pos-view";
import { requireRole } from "@/lib/auth/authorization";
import { getPosCatalog, getPosCategories } from "@/lib/pos/pos-queries";
import { getCurrentShiftAction } from "@/lib/pos/pos-shift-actions";
import { getGeneralStoreSettings } from "@/lib/settings/store-settings-service";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const user = await requireRole("STAFF");
  const [categories, products, shiftRes, generalSettingsRes] = await Promise.all([
    getPosCategories(),
    getPosCatalog(),
    getCurrentShiftAction(),
    getGeneralStoreSettings(),
  ]);

  const { storeName, legalBusinessName, warehouseAddress, supportPhone, binNumber } =
    generalSettingsRes.settings;

  return (
    <PosView
      products={products}
      categories={categories}
      cashierName={user.name || user.email || "Cashier"}
      cashierRole={user.role}
      initialShift={shiftRes.success ? shiftRes.data : null}
      storeSettings={{
        storeName,
        legalBusinessName,
        warehouseAddress,
        supportPhone,
        binNumber,
      }}
    />
  );
}
