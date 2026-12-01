"use client";

import { BarcodeSvg } from "@/components/admin/products/admin-product-barcode-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select-native";
import type { AdminInventoryItem } from "@/lib/admin/inventory/inventory-queries";
import JsBarcode from "jsbarcode";
import { Minus, Plus, Printer, Tag, X } from "lucide-react";
import * as React from "react";

export { BarcodeSvg };

interface AdminInventoryBarcodeModalProps {
  items: AdminInventoryItem[] | null;
  onClose: () => void;
}

export function AdminInventoryBarcodeModal({ items, onClose }: AdminInventoryBarcodeModalProps) {
  const [barcodeLabelSize, setBarcodeLabelSize] = React.useState<"standard" | "compact" | "sheet">(
    "standard"
  );
  const [barcodeQuantityMode, setBarcodeQuantityMode] = React.useState<
    "one-per-variant" | "by-stock" | "custom"
  >("one-per-variant");
  const [barcodeCustomQuantity, setBarcodeCustomQuantity] = React.useState<number>(5);
  const [barcodeItemOverrides, setBarcodeItemOverrides] = React.useState<Record<string, number>>(
    {}
  );
  const [showVariantTuning, setShowVariantTuning] = React.useState<boolean>(true);

  const [prevItemsKey, setPrevItemsKey] = React.useState<string | null>(null);
  const currentKey = items ? items.map((i) => i.id).join(",") : null;
  if (items && prevItemsKey !== currentKey) {
    setPrevItemsKey(currentKey);
    setBarcodeLabelSize("standard");
    setBarcodeQuantityMode("one-per-variant");
    setBarcodeCustomQuantity(5);
    setBarcodeItemOverrides({});
    setShowVariantTuning(true);
  }

  if (!items) return null;

  const getItemCount = (id: string, available: number) => {
    if (barcodeItemOverrides[id] !== undefined) {
      return barcodeItemOverrides[id];
    }
    if (barcodeQuantityMode === "by-stock") {
      return Math.max(0, available);
    }
    if (barcodeQuantityMode === "custom") {
      return barcodeCustomQuantity;
    }
    return 1;
  };

  const selectedItemCount = items.filter(
    (item) => getItemCount(item.id, item.available) > 0
  ).length;

  const totalLabels = items.reduce((acc, item) => acc + getItemCount(item.id, item.available), 0);

  const toggleItemSelection = (id: string, available: number) => {
    const current = getItemCount(id, available);
    setBarcodeItemOverrides((prev) => {
      if (current > 0) {
        return { ...prev, [id]: 0 };
      }
      const fallback =
        barcodeQuantityMode === "by-stock"
          ? Math.max(1, available)
          : barcodeQuantityMode === "custom"
            ? barcodeCustomQuantity
            : 1;
      return { ...prev, [id]: fallback };
    });
  };

  const selectAllItems = () => {
    setBarcodeItemOverrides({});
  };

  const clearAllItems = () => {
    const next: Record<string, number> = {};
    for (const item of items) {
      next[item.id] = 0;
    }
    setBarcodeItemOverrides(next);
  };

  const selectInStockItems = () => {
    const next: Record<string, number> = {};
    for (const item of items) {
      if (item.available <= 0) {
        next[item.id] = 0;
      }
    }
    setBarcodeItemOverrides(next);
  };

  return (
    <div className="animate-in fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs duration-150">
      <div className="border-vl-dark-900/20 flex max-h-[90vh] w-full max-w-4xl flex-col rounded-sm border bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="border-vl-dark-900/10 flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Tag className="text-vl-dark-900 size-4" />
            <h3 className="text-vl-dark-900 text-sm font-semibold">
              Print Barcodes & Price Tags ({items.length}{" "}
              {items.length === 1 ? "variant" : "variants"})
            </h3>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onClose}
            className="text-vl-dark-900/40 hover:text-vl-dark-900"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Modal Settings Bar */}
        <div className="border-vl-dark-900/10 bg-vl-white-200 flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-vl-dark-900/70 font-semibold">Format:</span>
              <NativeSelect
                value={barcodeLabelSize}
                onChange={(e) =>
                  setBarcodeLabelSize(e.target.value as "standard" | "compact" | "sheet")
                }
                size="sm"
                className="w-auto"
              >
                <option value="standard">50mm × 30mm (Thermal Roll)</option>
                <option value="compact">40mm × 25mm (Compact Tag)</option>
                <option value="sheet">A4 Sheet (24 Grid)</option>
              </NativeSelect>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-vl-dark-900/70 font-semibold">Quantity:</span>
              <NativeSelect
                value={barcodeQuantityMode}
                onChange={(e) => {
                  setBarcodeQuantityMode(
                    e.target.value as "one-per-variant" | "by-stock" | "custom"
                  );
                  setBarcodeItemOverrides({});
                }}
                size="sm"
                className="w-auto"
              >
                <option value="one-per-variant">1 Label per Variant</option>
                <option value="by-stock">Match Available Stock</option>
                <option value="custom">Custom Quantity</option>
              </NativeSelect>
            </div>

            {/* Custom Quantity Stepper & Presets */}
            {barcodeQuantityMode === "custom" && (
              <div className="border-vl-dark-900/20 flex flex-wrap items-center gap-1.5 rounded-sm border bg-white px-2 py-1 shadow-2xs">
                <span className="text-vl-dark-900/70 text-[11px] font-semibold">Copies:</span>
                <div className="flex items-center">
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-xs"
                    onClick={() => setBarcodeCustomQuantity((prev) => Math.max(1, prev - 1))}
                    className="text-vl-dark-900 size-6 rounded-xs p-0"
                    title="Decrease"
                  >
                    <Minus className="size-3" />
                  </Button>
                  <Input
                    type="number"
                    min="1"
                    max="500"
                    value={barcodeCustomQuantity}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!isNaN(val) && val > 0) {
                        setBarcodeCustomQuantity(Math.min(500, val));
                      }
                    }}
                    size="sm"
                    className="h-6 w-12 px-1 text-center font-mono text-xs font-bold"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-xs"
                    onClick={() => setBarcodeCustomQuantity((prev) => Math.min(500, prev + 1))}
                    className="text-vl-dark-900 size-6 rounded-xs p-0"
                    title="Increase"
                  >
                    <Plus className="size-3" />
                  </Button>
                </div>

                <div className="border-vl-dark-900/10 flex items-center gap-1 border-l pl-1">
                  {[1, 2, 5, 10, 25, 50].map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant={barcodeCustomQuantity === preset ? "primary" : "secondary"}
                      size="xs"
                      onClick={() => setBarcodeCustomQuantity(preset)}
                      className="h-6 px-1.5 py-0.5 text-[10px] font-semibold"
                    >
                      {preset}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Total & Print Button */}
          <div className="flex items-center gap-3">
            <div className="bg-vl-dark-900/5 flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs">
              <span className="text-vl-dark-900/60">Total:</span>
              <span className="text-vl-dark-900 font-bold">{totalLabels}</span>
              <span className="text-vl-dark-900/60">{totalLabels === 1 ? "Label" : "Labels"}</span>
            </div>

            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={totalLabels === 0}
              onClick={() => window.print()}
              className="gap-2"
            >
              <Printer className="size-3.5" />
              <span>Print Labels Now</span>
            </Button>
          </div>
        </div>

        {/* Individual Variant Selection & Fine-Tuning Drawer */}
        {items.length > 1 && (
          <div className="border-vl-dark-900/10 border-b bg-white px-5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => setShowVariantTuning(!showVariantTuning)}
                className="text-vl-dark-900 h-auto p-0 font-semibold hover:underline"
              >
                <span>
                  {showVariantTuning ? "▲ Hide" : "▼ Select"} variants & quantities (
                  {selectedItemCount}/{items.length} selected)
                </span>
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={selectAllItems}
                  className="text-vl-dark-900/80 hover:text-vl-dark-900 h-auto p-0 text-[11px] hover:underline"
                >
                  Select All
                </Button>
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={clearAllItems}
                  className="text-vl-dark-900/80 hover:text-vl-dark-900 h-auto p-0 text-[11px] hover:underline"
                >
                  Deselect All
                </Button>
                {items.some((item) => item.available <= 0) && (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={selectInStockItems}
                    className="text-vl-dark-900/80 hover:text-vl-dark-900 h-auto p-0 text-[11px] hover:underline"
                  >
                    In Stock Only
                  </Button>
                )}
                {Object.keys(barcodeItemOverrides).length > 0 && (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={() => setBarcodeItemOverrides({})}
                    className="h-auto p-0 text-[11px] text-red-600 hover:underline"
                  >
                    Reset
                  </Button>
                )}
              </div>
            </div>

            {showVariantTuning && (
              <div className="border-vl-dark-900/10 bg-vl-white-200 mt-2 max-h-36 space-y-1.5 overflow-y-auto rounded-sm border p-2">
                {items.map((item) => {
                  const count = getItemCount(item.id, item.available);
                  const isSelected = count > 0;

                  return (
                    <div
                      key={item.id}
                      className={`border-vl-dark-900/5 flex items-center justify-between gap-2 rounded-xs border bg-white px-2.5 py-1 text-xs transition-opacity ${
                        isSelected ? "opacity-100" : "opacity-55"
                      }`}
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleItemSelection(item.id, item.available)}
                          className="accent-vl-dark-900 size-3.5 shrink-0 cursor-pointer rounded-xs"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          <span className="text-vl-dark-900 font-semibold">
                            {item.product.name}
                          </span>
                          <span className="text-vl-dark-900/60 ml-2 font-mono text-[10px]">
                            {item.sku}
                          </span>
                          <span className="text-vl-dark-900/50 ml-2 text-[10px]">
                            {[
                              item.size ? `Size: ${item.size}` : null,
                              item.color ? `Color: ${item.color}` : null,
                            ]
                              .filter(Boolean)
                              .join(" • ") || "Default"}
                          </span>
                          <span className="ml-2 text-[10px] text-zinc-400">
                            (Stock: {item.available})
                          </span>
                        </span>
                      </label>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="secondary"
                          size="icon-xs"
                          onClick={() =>
                            setBarcodeItemOverrides((prev) => ({
                              ...prev,
                              [item.id]: Math.max(0, count - 1),
                            }))
                          }
                          className="text-vl-dark-900 size-5 rounded-xs p-0"
                        >
                          <Minus className="size-2.5" />
                        </Button>
                        <Input
                          type="number"
                          min="0"
                          max="500"
                          value={count}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            if (!isNaN(val) && val >= 0) {
                              setBarcodeItemOverrides((prev) => ({
                                ...prev,
                                [item.id]: Math.min(500, val),
                              }));
                            }
                          }}
                          size="sm"
                          className="h-6 w-12 px-1 text-center font-mono text-xs font-bold"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          size="icon-xs"
                          onClick={() =>
                            setBarcodeItemOverrides((prev) => ({
                              ...prev,
                              [item.id]: Math.min(500, count + 1),
                            }))
                          }
                          className="text-vl-dark-900 size-5 rounded-xs p-0"
                        >
                          <Plus className="size-2.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          disabled={count === Math.min(500, Math.max(0, item.available))}
                          onClick={() =>
                            setBarcodeItemOverrides((prev) => ({
                              ...prev,
                              [item.id]: Math.min(500, Math.max(0, item.available)),
                            }))
                          }
                          title={`Set quantity to available stock (${item.available})`}
                          className="text-vl-dark-900 h-5 rounded-xs px-1.5 text-[10px] font-semibold"
                        >
                          Stock ({item.available})
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Live Tag Preview Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {totalLabels === 0 ? (
            <div className="text-vl-dark-900/50 flex h-40 items-center justify-center text-center text-xs">
              No variants selected. Check at least one variant above to preview and print labels.
            </div>
          ) : (
            <div
              id="vibelock-inventory-printable-labels"
              data-label-size={barcodeLabelSize}
              className="flex flex-wrap justify-center gap-3"
            >
              {items.flatMap((item) => {
                const count = getItemCount(item.id, item.available);
                if (count <= 0) return [];

                return Array.from({ length: count }, (_, idx) => (
                  <div
                    key={`${item.id}-${idx}`}
                    className={`vibelock-inventory-label-card border-vl-dark-900/30 relative flex flex-col justify-center overflow-hidden rounded-sm border border-dashed bg-white px-[1mm] py-[1mm] text-center text-black shadow-xs ${
                      barcodeLabelSize === "compact"
                        ? "h-[25mm] w-[40mm] gap-[1mm]"
                        : barcodeLabelSize === "sheet"
                          ? "h-[30mm] w-[48mm] gap-[1.5mm]"
                          : "h-[30mm] w-[50mm] gap-[1.5mm]"
                    }`}
                  >
                    {count > 1 && (
                      <span className="no-print text-vl-dark-900/40 absolute top-0.5 right-1 font-mono text-[8px]">
                        #{idx + 1}
                      </span>
                    )}
                    {/* Top Info Block: Product Name + Price, Color + Size */}
                    <div className="flex w-full shrink-0 flex-col gap-1.5">
                      {/* Row 1: Product Name (left) & Price (right) */}
                      <div className="flex items-baseline justify-between gap-1.5">
                        <p
                          className={`min-w-0 truncate text-left leading-tight font-bold text-black uppercase ${
                            barcodeLabelSize === "compact" ? "text-[10.5px]" : "text-[11.5px]"
                          }`}
                        >
                          {item.product.name}
                        </p>
                        <span
                          className={`shrink-0 leading-none font-extrabold text-black ${
                            barcodeLabelSize === "compact" ? "text-[14.5px]" : "text-[17px]"
                          }`}
                        >
                          ৳{item.discountPrice ?? item.sellingPrice}
                        </span>
                      </div>

                      {/* Row 2: Color (left) & Size (right) */}
                      {(item.color || item.size) && (
                        <div
                          className={`flex items-center justify-between gap-1.5 leading-none font-bold text-black uppercase ${
                            barcodeLabelSize === "compact" ? "text-[9.5px]" : "text-[11px]"
                          }`}
                        >
                          <span className="min-w-0 truncate text-left">{item.color || ""}</span>
                          <span className="shrink-0">{item.size ? `SIZE: ${item.size}` : ""}</span>
                        </div>
                      )}
                    </div>

                    {/* Row 3 & 4: Large Centered Barcode + Tight SKU */}
                    <div className="flex w-full shrink-0 flex-col items-center">
                      <BarcodeSvg
                        value={item.sku}
                        className={barcodeLabelSize === "compact" ? "h-[9mm]" : "h-[11mm]"}
                      />
                      <p className="mt-0.5 w-full truncate text-center font-mono text-[7.5px] leading-none font-semibold tracking-wider text-black">
                        {item.sku}
                      </p>
                    </div>
                  </div>
                ));
              })}
            </div>
          )}
        </div>

        <div className="border-vl-dark-900/10 text-vl-dark-900/60 flex items-center justify-between border-t bg-white px-5 py-2.5 text-xs">
          <span>Previewing labels before printing. Press Print Labels Now to send to printer.</span>
          <Button
            type="button"
            variant="link"
            size="xs"
            onClick={onClose}
            className="text-vl-dark-900 h-auto p-0 font-semibold hover:underline"
          >
            Close
          </Button>
        </div>
      </div>

      {/* ── Print Stylesheet for Labels ── */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #vibelock-inventory-printable-labels,
          #vibelock-inventory-printable-labels * {
            visibility: visible !important;
          }
          #vibelock-inventory-printable-labels {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: white !important;
            margin: 0 !important;
            padding: 0 !important;
            display: flex !important;
            flex-wrap: wrap !important;
            gap: 1mm !important;
            justify-content: flex-start !important;
            z-index: 999999 !important;
          }
          #vibelock-inventory-printable-labels[data-label-size="sheet"] {
            padding: 3mm !important;
            gap: 2mm !important;
          }
          .vibelock-inventory-label-card {
            border: 1px solid #101114 !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          @page {
            margin: 1mm;
            size: auto;
          }
        }
      `}</style>
    </div>
  );
}
