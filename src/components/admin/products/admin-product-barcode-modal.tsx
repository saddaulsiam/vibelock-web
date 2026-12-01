"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select-native";
import type { AdminProductItem } from "@/lib/admin/catalog/catalog-queries";
import JsBarcode from "jsbarcode";
import { Minus, Plus, Printer, Tag, X } from "lucide-react";
import * as React from "react";

const QUIET_MODULES = 10;

export function BarcodeSvg({
  value,
  className = "h-8",
}: {
  value: string;
  height?: number;
  className?: string;
}) {
  const encoded = React.useMemo(() => {
    if (!value) return null;
    try {
      const output: { encodings?: Array<{ data: string }> } = {};
      JsBarcode(output as unknown as SVGSVGElement, value, { format: "CODE128" });
      const binary = output.encodings?.[0]?.data;
      if (!binary) return null;

      const bars: Array<{ x: number; width: number }> = [];
      let runStart = -1;
      for (let i = 0; i < binary.length; i++) {
        if (binary[i] === "1") {
          if (runStart === -1) runStart = i;
        } else if (runStart !== -1) {
          bars.push({ x: runStart + QUIET_MODULES, width: i - runStart });
          runStart = -1;
        }
      }
      if (runStart !== -1) {
        bars.push({ x: runStart + QUIET_MODULES, width: binary.length - runStart });
      }

      return {
        totalWidth: binary.length + QUIET_MODULES * 2,
        bars,
      };
    } catch {
      return null;
    }
  }, [value]);

  if (!encoded) return null;

  return (
    <svg
      viewBox={`0 0 ${encoded.totalWidth} 100`}
      className={`mx-auto block w-full ${className}`}
      preserveAspectRatio="none"
      style={{ shapeRendering: "crispEdges" }}
      aria-label={`Barcode: ${value}`}
    >
      <rect x={0} y={0} width={encoded.totalWidth} height={100} fill="#ffffff" />
      {encoded.bars.map((bar) => (
        <rect key={bar.x} x={bar.x} y={0} width={bar.width} height={100} fill="#000000" />
      ))}
    </svg>
  );
}

export interface AdminProductBarcodeModalProps {
  products: AdminProductItem[] | null;
  onClose: () => void;
}

export function AdminProductBarcodeModal({ products, onClose }: AdminProductBarcodeModalProps) {
  const [barcodeLabelSize, setBarcodeLabelSize] = React.useState<"standard" | "compact" | "sheet">(
    "standard"
  );
  const [barcodeQuantityMode, setBarcodeQuantityMode] = React.useState<
    "one-per-variant" | "by-stock" | "custom"
  >("one-per-variant");
  const [barcodeCustomQuantity, setBarcodeCustomQuantity] = React.useState<number>(5);
  const [barcodeVariantOverrides, setBarcodeVariantOverrides] = React.useState<
    Record<string, number>
  >({});
  const [showVariantTuning, setShowVariantTuning] = React.useState<boolean>(true);

  const [prevProductsKey, setPrevProductsKey] = React.useState<string | null>(null);
  const currentKey = products ? products.map((p) => p.id).join(",") : null;
  if (products && prevProductsKey !== currentKey) {
    setPrevProductsKey(currentKey);
    setBarcodeLabelSize("standard");
    setBarcodeQuantityMode("one-per-variant");
    setBarcodeCustomQuantity(5);
    setBarcodeVariantOverrides({});
    setShowVariantTuning(true);
  }

  if (!products) return null;

  const getVariantCount = (id: string, stock: number) => {
    if (barcodeVariantOverrides[id] !== undefined) {
      return barcodeVariantOverrides[id];
    }
    if (barcodeQuantityMode === "by-stock") {
      return Math.max(0, stock);
    }
    if (barcodeQuantityMode === "custom") {
      return barcodeCustomQuantity;
    }
    return 1;
  };

  const allVariantEntries = products.flatMap((product) => {
    const variants =
      product.variants && product.variants.length > 0
        ? product.variants
        : [
            {
              id: product.id,
              sku: product.skus[0] || product.slug,
              size: null,
              color: null,
              sellingPrice: product.minSellingPrice ?? 0,
              discountPrice: product.minDiscountPrice,
              stock: product.totalStock,
            },
          ];
    return variants.map((v) => ({ product, v }));
  });

  const selectedVariantCount = allVariantEntries.filter(
    ({ v }) => getVariantCount(v.id, v.stock) > 0
  ).length;

  const totalLabels = allVariantEntries.reduce(
    (acc, { v }) => acc + getVariantCount(v.id, v.stock),
    0
  );

  const toggleVariantSelection = (id: string, stock: number) => {
    const current = getVariantCount(id, stock);
    setBarcodeVariantOverrides((prev) => {
      if (current > 0) {
        return { ...prev, [id]: 0 };
      }
      const fallback =
        barcodeQuantityMode === "by-stock"
          ? Math.max(1, stock)
          : barcodeQuantityMode === "custom"
            ? barcodeCustomQuantity
            : 1;
      return { ...prev, [id]: fallback };
    });
  };

  const selectAllVariants = () => {
    setBarcodeVariantOverrides({});
  };

  const clearAllVariants = () => {
    const next: Record<string, number> = {};
    for (const { v } of allVariantEntries) {
      next[v.id] = 0;
    }
    setBarcodeVariantOverrides(next);
  };

  const selectInStockVariants = () => {
    const next: Record<string, number> = {};
    for (const { v } of allVariantEntries) {
      if (v.stock <= 0) {
        next[v.id] = 0;
      }
    }
    setBarcodeVariantOverrides(next);
  };

  return (
    <div className="animate-in fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs duration-150">
      <div className="border-vl-dark-900/20 flex max-h-[90vh] w-full max-w-4xl flex-col rounded-sm border bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="border-vl-dark-900/10 flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Tag className="text-vl-dark-900 size-4" />
            <h3 className="text-vl-dark-900 text-sm font-semibold">
              Print Price Tags & Barcodes ({products.length}{" "}
              {products.length === 1 ? "product" : "products"})
            </h3>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="text-vl-dark-900/60 hover:text-vl-dark-900 size-7"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Modal Settings Bar */}
        <div className="border-vl-dark-900/10 bg-vl-white-200 flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            {/* Format selection */}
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

            {/* Quantity mode */}
            <div className="flex items-center gap-1.5">
              <span className="text-vl-dark-900/70 font-semibold">Quantity:</span>
              <NativeSelect
                value={barcodeQuantityMode}
                onChange={(e) => {
                  setBarcodeQuantityMode(
                    e.target.value as "one-per-variant" | "by-stock" | "custom"
                  );
                  setBarcodeVariantOverrides({});
                }}
                size="sm"
                className="w-auto"
              >
                <option value="one-per-variant">1 Label per Variant</option>
                <option value="by-stock">Match Current Stock Count</option>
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
                    size="icon"
                    onClick={() => setBarcodeCustomQuantity((prev) => Math.max(1, prev - 1))}
                    className="size-6 rounded-xs"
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
                    size="icon"
                    onClick={() => setBarcodeCustomQuantity((prev) => Math.min(500, prev + 1))}
                    className="size-6 rounded-xs"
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
                      className="h-5 px-1.5 text-[10px]"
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
              size="default"
              disabled={totalLabels === 0}
              onClick={() => window.print()}
            >
              <Printer className="size-3.5" />
              <span>Print Labels Now</span>
            </Button>
          </div>
        </div>

        {/* Individual Variant Selection & Fine-Tuning Drawer */}
        {allVariantEntries.length > 1 && (
          <div className="border-vl-dark-900/10 border-b bg-white px-5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setShowVariantTuning(!showVariantTuning)}
                className="text-vl-dark-900 gap-1.5 font-semibold"
              >
                <span>
                  {showVariantTuning ? "▲ Hide" : "▼ Select"} variants & quantities (
                  {selectedVariantCount}/{allVariantEntries.length} selected)
                </span>
              </Button>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={selectAllVariants}
                  className="text-vl-dark-900/80 hover:text-vl-dark-900 text-[11px]"
                >
                  Select All
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={clearAllVariants}
                  className="text-vl-dark-900/80 hover:text-vl-dark-900 text-[11px]"
                >
                  Deselect All
                </Button>
                {allVariantEntries.some(({ v }) => v.stock <= 0) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={selectInStockVariants}
                    className="text-vl-dark-900/80 hover:text-vl-dark-900 text-[11px]"
                  >
                    In Stock Only
                  </Button>
                )}
                {Object.keys(barcodeVariantOverrides).length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setBarcodeVariantOverrides({})}
                    className="text-[11px] text-red-600 hover:text-red-700"
                  >
                    Reset
                  </Button>
                )}
              </div>
            </div>

            {showVariantTuning && (
              <div className="border-vl-dark-900/10 bg-vl-white-200 mt-2 max-h-36 space-y-1.5 overflow-y-auto rounded-sm border p-2">
                {allVariantEntries.map(({ product, v }) => {
                  const count = getVariantCount(v.id, v.stock);
                  const isSelected = count > 0;

                  return (
                    <div
                      key={v.id}
                      className={`border-vl-dark-900/5 flex items-center justify-between gap-2 rounded-xs border bg-white px-2.5 py-1 text-xs transition-opacity ${
                        isSelected ? "opacity-100" : "opacity-55"
                      }`}
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleVariantSelection(v.id, v.stock)}
                          className="accent-vl-dark-900 size-3.5 shrink-0 cursor-pointer rounded-xs"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          <span className="text-vl-dark-900 font-semibold">{product.name}</span>
                          <span className="text-vl-dark-900/60 ml-2 font-mono text-[10px]">
                            {v.sku}
                          </span>
                          <span className="text-vl-dark-900/50 ml-2 text-[10px]">
                            {[
                              v.size ? `Size: ${v.size}` : null,
                              v.color ? `Color: ${v.color}` : null,
                            ]
                              .filter(Boolean)
                              .join(" • ") || "Default"}
                          </span>
                          <span className="ml-2 text-[10px] text-zinc-400">(Stock: {v.stock})</span>
                        </span>
                      </label>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="secondary"
                          size="icon"
                          onClick={() =>
                            setBarcodeVariantOverrides((prev) => ({
                              ...prev,
                              [v.id]: Math.max(0, count - 1),
                            }))
                          }
                          className="size-5 rounded-xs"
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
                              setBarcodeVariantOverrides((prev) => ({
                                ...prev,
                                [v.id]: Math.min(500, val),
                              }));
                            }
                          }}
                          size="sm"
                          className="h-6 w-12 px-1 text-center font-mono text-xs font-bold"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          size="icon"
                          onClick={() =>
                            setBarcodeVariantOverrides((prev) => ({
                              ...prev,
                              [v.id]: Math.min(500, count + 1),
                            }))
                          }
                          className="size-5 rounded-xs"
                        >
                          <Plus className="size-2.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          disabled={count === Math.min(500, Math.max(0, v.stock))}
                          onClick={() =>
                            setBarcodeVariantOverrides((prev) => ({
                              ...prev,
                              [v.id]: Math.min(500, Math.max(0, v.stock)),
                            }))
                          }
                          title={`Set quantity to available stock (${v.stock})`}
                          className="h-5 rounded-xs px-1.5 text-[10px] font-semibold"
                        >
                          Stock ({v.stock})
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
              id="vibelock-printable-labels"
              data-label-size={barcodeLabelSize}
              className="flex flex-wrap justify-center gap-3"
            >
              {allVariantEntries.flatMap(({ product, v }) => {
                const count = getVariantCount(v.id, v.stock);
                if (count <= 0) return [];

                return Array.from({ length: count }, (_, idx) => (
                  <div
                    key={`${v.id}-${idx}`}
                    className={`vibelock-label-card border-vl-dark-900/30 relative flex flex-col justify-center overflow-hidden rounded-sm border border-dashed bg-white px-[1mm] py-[1mm] text-center text-black shadow-xs ${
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
                          {product.name}
                        </p>
                        <span
                          className={`shrink-0 leading-none font-extrabold text-black ${
                            barcodeLabelSize === "compact" ? "text-[14.5px]" : "text-[17px]"
                          }`}
                        >
                          ৳{v.discountPrice ?? v.sellingPrice}
                        </span>
                      </div>

                      {/* Row 2: Color (left) & Size (right) */}
                      {(v.color || v.size) && (
                        <div
                          className={`flex items-center justify-between gap-1.5 leading-none font-bold text-black uppercase ${
                            barcodeLabelSize === "compact" ? "text-[9.5px]" : "text-[11px]"
                          }`}
                        >
                          <span className="min-w-0 truncate text-left">{v.color || ""}</span>
                          <span className="shrink-0">{v.size ? `SIZE: ${v.size}` : ""}</span>
                        </div>
                      )}
                    </div>

                    {/* Row 3 & 4: Large Centered Barcode + Tight SKU */}
                    <div className="flex w-full shrink-0 flex-col items-center">
                      <BarcodeSvg
                        value={v.sku}
                        className={barcodeLabelSize === "compact" ? "h-[9mm]" : "h-[11mm]"}
                      />
                      <p className="mt-0.5 w-full truncate text-center font-mono text-[7.5px] leading-none font-semibold tracking-wider text-black">
                        {v.sku}
                      </p>
                    </div>
                  </div>
                ));
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="border-vl-dark-900/10 text-vl-dark-900/60 flex items-center justify-between border-t bg-white px-5 py-2.5 text-xs">
          <span>Previewing labels before printing. Press Print Now to send to printer.</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="text-vl-dark-900 font-semibold"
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
          #vibelock-printable-labels,
          #vibelock-printable-labels * {
            visibility: visible !important;
          }
          #vibelock-printable-labels {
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
          #vibelock-printable-labels[data-label-size="sheet"] {
            padding: 3mm !important;
            gap: 2mm !important;
          }
          .vibelock-label-card {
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
