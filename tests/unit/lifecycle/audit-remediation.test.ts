import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockAuth = vi.hoisted(() => vi.fn());
const mockCookies = vi.hoisted(() => vi.fn());
const mockRequireRole = vi.hoisted(() => vi.fn());
const mockIsCustomerSuspended = vi.hoisted(() => vi.fn());

const mockPrisma = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
  },
  session: {
    findUnique: vi.fn(),
  },
  cart: {
    findUnique: vi.fn(),
  },
  productVariant: {
    findMany: vi.fn(),
  },
  category: {
    findUnique: vi.fn(),
  },
  review: {
    findMany: vi.fn(),
    count: vi.fn(),
    aggregate: vi.fn(),
    groupBy: vi.fn(),
  },
}));

vi.mock("@/lib/prisma/client", () => ({
  default: mockPrisma,
}));

vi.mock("@/lib/auth/suspension", () => ({
  isCustomerSuspended: mockIsCustomerSuspended,
}));

vi.mock("@/lib/auth/authorization", () => ({
  requireRole: mockRequireRole,
}));

vi.mock("next/headers", () => ({
  cookies: mockCookies,
}));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("@/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/auth")>();
  return {
    ...actual,
    auth: mockAuth,
  };
});

import { authConfig } from "@/auth";
import { mapCart } from "@/lib/cart/mappers";
import { getCart } from "@/lib/cart/queries";
import { getCatalogFilterOptions, getCategoryBySlug } from "@/lib/catalog/queries";
import { getAdminReviews, getProductReviews } from "@/lib/reviews/queries";

describe("Data Lifecycle Audit Findings Remediation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsCustomerSuspended.mockResolvedValue(false);
    mockRequireRole.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    mockCookies.mockResolvedValue({ get: () => undefined });
  });

  describe("1. Authentication: OAuth & JWT deactivation enforcement", () => {
    it("rejects inactive user during OAuth signIn when email is provided", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: "user-1", isActive: false });

      const allowed = await authConfig.callbacks?.signIn?.({
        user: { id: "user-1", email: "inactive@vibelock.com" } as never,
        account: { provider: "google" } as never,
      });

      expect(allowed).toBe(false);
    });

    it("rejects inactive user during OAuth signIn via ID fallback when email is missing", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: "user-no-email", isActive: false });

      const allowed = await authConfig.callbacks?.signIn?.({
        user: { id: "user-no-email" } as never,
        account: { provider: "google" } as never,
      });

      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: "user-no-email" },
        select: { id: true, isActive: true },
      });
      expect(allowed).toBe(false);
    });

    it("allows active user during OAuth signIn", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: "user-active", isActive: true });

      const allowed = await authConfig.callbacks?.signIn?.({
        user: { id: "user-active", email: "active@vibelock.com" } as never,
        account: { provider: "google" } as never,
      });

      expect(allowed).toBe(true);
    });

    it("invalidates existing JWT when user is deactivated in database", async () => {
      mockPrisma.session.findUnique.mockResolvedValue({
        id: "sess-1",
        userId: "user-deactivated",
        expires: new Date(Date.now() + 60_000),
        user: {
          id: "user-deactivated",
          role: "STAFF",
          emailVerified: new Date(),
          isActive: false,
        },
      });

      const result = await authConfig.callbacks?.jwt?.({
        token: {
          id: "user-deactivated",
          sub: "user-deactivated",
          sessionToken: "tok-123",
        } as never,
      } as never);

      expect(result).toBeNull();
    });
  });

  describe("2. Cart: inactive variant handling", () => {
    const buildPrismaCart = () => ({
      id: "cart-1",
      userId: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
      items: [
        {
          id: "ci-inactive",
          cartId: "cart-1",
          variantId: "var-inactive",
          quantity: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
          variant: {
            id: "var-inactive",
            productId: "prod-1",
            sku: "VL-ARCHIVED",
            size: "M",
            color: "Black",
            weight: null,
            costPrice: new Prisma.Decimal(400),
            sellingPrice: new Prisma.Decimal(900),
            discountPrice: null,
            isActive: false,
            archivedAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
            product: {
              id: "prod-1",
              name: "Heavy Tee",
              slug: "heavy-tee",
              description: null,
              specifications: null,
              status: "PUBLISHED" as const,
              isFeatured: false,
              badgeLabel: null,
              badgeVariant: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              images: [],
            },
            inventoryTransactions: [{ quantity: 10 }],
            inventoryReservations: [],
          },
        },
        {
          id: "ci-active",
          cartId: "cart-1",
          variantId: "var-active",
          quantity: 2,
          createdAt: new Date(),
          updatedAt: new Date(),
          variant: {
            id: "var-active",
            productId: "prod-1",
            sku: "VL-ACTIVE",
            size: "L",
            color: "White",
            weight: null,
            costPrice: new Prisma.Decimal(400),
            sellingPrice: new Prisma.Decimal(900),
            discountPrice: null,
            isActive: true,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            product: {
              id: "prod-1",
              name: "Heavy Tee",
              slug: "heavy-tee",
              description: null,
              specifications: null,
              status: "PUBLISHED" as const,
              isFeatured: false,
              badgeLabel: null,
              badgeVariant: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              images: [],
            },
            inventoryTransactions: [{ quantity: 5 }],
            inventoryReservations: [],
          },
        },
      ],
    });

    it("preserves inactive cart item as non-purchasable while keeping active items purchasable", async () => {
      mockAuth.mockResolvedValue({ user: { id: "user-1" } });
      mockPrisma.cart.findUnique.mockResolvedValue(buildPrismaCart());

      const cart = await getCart();
      expect(cart).not.toBeNull();
      expect(cart!.items).toHaveLength(2);

      const inactiveItem = cart!.items.find((i) => i.variantId === "var-inactive")!;
      expect(inactiveItem.variant.available).toBe(false);
      expect(inactiveItem.availableQuantity).toBe(0);

      const activeItem = cart!.items.find((i) => i.variantId === "var-active")!;
      expect(activeItem.variant.available).toBe(true);
      expect(activeItem.availableQuantity).toBe(5);
    });

    it("mapCart also marks items from non-PUBLISHED products as unavailable", () => {
      const cartData = buildPrismaCart();
      cartData.items[1].variant.product.status = "ARCHIVED" as never;
      const mapped = mapCart(cartData as never);
      expect(mapped.items[1].variant.available).toBe(false);
      expect(mapped.items[1].availableQuantity).toBe(0);
    });
  });

  describe("3. Reviews: null user fallback & verified status preservation", () => {
    it("renders Verified Customer fallback when review.user is null while preserving verified status", async () => {
      mockPrisma.review.findMany.mockResolvedValue([
        {
          id: "rev-1",
          userId: null,
          productId: "prod-1",
          rating: 5,
          comment: "Great quality!",
          verified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          user: null,
        },
        {
          id: "rev-2",
          userId: "user-2",
          productId: "prod-1",
          rating: 4,
          comment: "Nice fit",
          verified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          user: { id: "user-2", name: "Saddaul Siam", image: null },
        },
      ]);

      const { reviews } = await getProductReviews("prod-1");
      expect(reviews).toHaveLength(2);
      expect(reviews[0].user.name).toBe("Verified Customer");
      expect(reviews[0].verified).toBe(true);
      expect(reviews[1].user.name).toBe("Saddaul Siam");
    });

    it("renders Deleted Customer fallback in getAdminReviews when user is null", async () => {
      mockPrisma.review.count.mockResolvedValue(1);
      mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: 5 } });
      mockPrisma.review.groupBy.mockResolvedValue([{ rating: 5, _count: { rating: 1 } }]);
      mockPrisma.review.findMany.mockResolvedValue([
        {
          id: "rev-1",
          userId: null,
          productId: "prod-1",
          rating: 5,
          comment: "Great",
          verified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          user: null,
          product: { id: "prod-1", name: "Tee", slug: "tee", images: [] },
        },
      ]);

      const res = await getAdminReviews({ take: 10, skip: 0 });
      expect(res.reviews[0].user.name).toBe("Deleted Customer");
      expect(res.reviews[0].verified).toBe(true);
    });
  });

  describe("4. Catalog: filter options & active category lookup", () => {
    it("excludes inactive variants from getCatalogFilterOptions", async () => {
      mockPrisma.productVariant.findMany
        .mockResolvedValueOnce([{ size: "M" }])
        .mockResolvedValueOnce([{ color: "Black" }]);

      const opts = await getCatalogFilterOptions();
      expect(opts).toEqual({ sizes: ["M"], colors: ["Black"] });
      expect(mockPrisma.productVariant.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: {
            isActive: true,
            product: { status: "PUBLISHED" },
            size: { not: null },
          },
        })
      );
      expect(mockPrisma.productVariant.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            isActive: true,
            product: { status: "PUBLISHED" },
            color: { not: null },
          },
        })
      );
    });

    it("returns null from getCategoryBySlug when category is inactive", async () => {
      mockPrisma.category.findUnique.mockResolvedValue({
        id: "cat-1",
        name: "Archived Tees",
        slug: "archived-tees",
        description: null,
        imageUrl: null,
        metaTitle: null,
        metaDescription: null,
        parentId: null,
        isActive: false,
        sortOrder: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const cat = await getCategoryBySlug("archived-tees");
      expect(cat).toBeNull();
    });

    it("returns CategorySummary from getCategoryBySlug when category is active", async () => {
      mockPrisma.category.findUnique.mockResolvedValue({
        id: "cat-2",
        name: "Oversized Tees",
        slug: "oversized-tees",
        description: null,
        imageUrl: null,
        metaTitle: null,
        metaDescription: null,
        parentId: null,
        isActive: true,
        sortOrder: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const cat = await getCategoryBySlug("oversized-tees");
      expect(cat).not.toBeNull();
      expect(cat?.slug).toBe("oversized-tees");
    });
  });
});
