import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireRole = vi.hoisted(() => vi.fn());
const mockRecordAuditLog = vi.hoisted(() => vi.fn());
const mockRevalidatePath = vi.hoisted(() => vi.fn());
const mockRevalidateTag = vi.hoisted(() => vi.fn());

const mockPrisma = vi.hoisted(() => ({
  product: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
  },
  productVariant: {
    update: vi.fn(),
  },
  orderItem: {
    count: vi.fn(),
    findMany: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  session: {
    deleteMany: vi.fn(),
  },
  passwordResetToken: {
    deleteMany: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
    findFirst: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("@/lib/auth/authorization", () => ({
  requireRole: mockRequireRole,
}));

vi.mock("@/lib/audit", () => ({
  recordAuditLog: mockRecordAuditLog,
}));

vi.mock("@/lib/prisma/client", () => ({
  default: mockPrisma,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
  revalidateTag: mockRevalidateTag,
  updateTag: vi.fn(),
}));

import {
  deleteProductAction,
  toggleVariantActiveAction,
} from "@/lib/admin/catalog/product-actions";
import { bulkDeleteProductsAction } from "@/lib/admin/catalog/product-bulk-actions";
import { setAdminUserActiveAction } from "@/lib/admin/users/admin-user-actions";
import { isCustomerSuspended } from "@/lib/auth/suspension";

describe("VibeLock Data Lifecycle Standardization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireRole.mockResolvedValue({
      id: "admin-1",
      email: "admin@vibelock.com",
      name: "Admin",
      role: "ADMIN",
    });
    mockPrisma.$transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === "function") {
        return (arg as (tx: typeof mockPrisma) => Promise<unknown>)(mockPrisma);
      }
      return arg;
    });
  });

  it("enforces lifecycle schema conventions and non-destructive migration SQL", () => {
    const schema = fs.readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
    const migrationSql = fs.readFileSync(
      path.resolve(
        __dirname,
        "../../../prisma/migrations/20261201_data_lifecycle_standardization/migration.sql"
      ),
      "utf8"
    );

    expect(schema).toContain("isActive       Boolean   @default(true)");
    expect(schema).toContain("deactivatedAt  DateTime?");
    expect(schema).toContain("archivedAt    DateTime?");
    expect(schema).toContain("user      User?    @relation(fields: [userId], references: [id], onDelete: SetNull)");

    // Non-destructive migration check
    expect(migrationSql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(migrationSql).not.toMatch(/\bDROP\s+COLUMN\b/i);
    expect(migrationSql).toContain('ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true');
  });

  it("blocks deleteProductAction when variant SKU exists in historical OrderItem", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({
      variants: [
        {
          sku: "VL-ARCHIVED-01",
          _count: { inventoryTransactions: 0, inventoryReservations: 0, cartItems: 0 },
        },
      ],
      _count: { reviews: 0 },
    });
    mockPrisma.orderItem.count.mockResolvedValue(2);

    const formData = new FormData();
    formData.set("id", "11111111-1111-4111-8111-111111111111");

    const result = await deleteProductAction({ error: null }, formData);
    expect(result.error).toContain("Archive it instead");
    expect(mockPrisma.product.delete).not.toHaveBeenCalled();
  });

  it("blocks bulkDeleteProductsAction for products referenced by OrderItem SKUs", async () => {
    mockPrisma.product.findMany.mockResolvedValue([
      {
        id: "prod-1",
        name: "Ordered Tee",
        variants: [
          {
            sku: "VL-ORD-01",
            _count: { inventoryTransactions: 0, inventoryReservations: 0, cartItems: 0 },
          },
        ],
        _count: { reviews: 0 },
      },
    ]);
    mockPrisma.orderItem.findMany.mockResolvedValue([{ sku: "VL-ORD-01" }]);

    const result = await bulkDeleteProductsAction(["prod-1"]);
    expect(result.error).toContain("Cannot delete selected product(s)");
    expect(mockPrisma.product.deleteMany).not.toHaveBeenCalled();
  });

  it("archives and restores individual variants via toggleVariantActiveAction", async () => {
    mockPrisma.productVariant.update.mockResolvedValue({
      id: "22222222-2222-4222-8222-222222222222",
      sku: "VL-VAR-01",
      isActive: false,
      productId: "prod-1",
    });

    const archiveRes = await toggleVariantActiveAction(
      "22222222-2222-4222-8222-222222222222",
      false
    );
    expect(archiveRes.error).toBeNull();
    expect(archiveRes.isActive).toBe(false);
    expect(mockPrisma.productVariant.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ isActive: false, archivedAt: expect.any(Date) }),
      })
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "VARIANT_ARCHIVED", entityType: "ProductVariant" })
    );
  });

  it("deactivates staff/admin users, revokes sessions/tokens, and blocks self-deactivation", async () => {
    const selfRes = await setAdminUserActiveAction("admin-1", false);
    expect(selfRes.success).toBe(false);
    expect(selfRes.error).toContain("cannot deactivate your own");

    mockPrisma.user.findUnique.mockResolvedValue({
      id: "staff-1",
      email: "staff@vibelock.com",
      role: "STAFF",
      isActive: true,
    });

    const res = await setAdminUserActiveAction("staff-1", false);
    expect(res.success).toBe(true);
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: "staff-1" },
      data: { isActive: false, deactivatedAt: expect.any(Date) },
    });
    expect(mockPrisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "staff-1" } });
    expect(mockPrisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: "staff-1" },
    });
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "ADMIN_USER_DEACTIVATED", entityId: "staff-1" }),
      })
    );
  });

  it("enforces isCustomerSuspended via AuditLog suspension records", async () => {
    mockPrisma.auditLog.findFirst.mockResolvedValue({ action: "CUSTOMER_ACCOUNT_SUSPENDED" });
    const suspended = await isCustomerSuspended("cust-1");
    expect(suspended).toBe(true);
  });

  it("never hard-deletes persisted Shipment records in shipping/service.ts", () => {
    const shippingService = fs.readFileSync(
      path.resolve(__dirname, "../../../src/lib/shipping/service.ts"),
      "utf8"
    );
    expect(shippingService).not.toContain("prisma.shipment.delete");
  });

  it("filters inactive ProductVariants in storefront, search, cart, checkout, and POS", () => {
    const filesToCheck = [
      "../../../src/lib/catalog/queries.ts",
      "../../../src/lib/catalog/discovery.ts",
      "../../../src/app/api/search/route.ts",
      "../../../src/app/api/chat/route.ts",
      "../../../src/lib/pos/pos-queries.ts",
      "../../../src/lib/pos/pos-actions.ts",
      "../../../src/lib/cart/mutations.ts",
      "../../../src/lib/checkout/actions.ts",
    ];

    for (const relPath of filesToCheck) {
      const src = fs.readFileSync(path.resolve(__dirname, relPath), "utf8");
      expect(src).toContain("isActive");
    }
  });
});
