"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getDisplayPhoneNumber } from "@/lib/config/contact";
import { printThermalSlip } from "@/lib/pos/pos-print-utils";
import type { PosReceiptData } from "@/lib/pos/pos-types";
import { CheckCircle, Printer, RotateCcw } from "lucide-react";
import { useEffect, useRef } from "react";

export interface PosReceiptStoreSettings {
  storeName: string;
  legalBusinessName: string;
  warehouseAddress: string;
  supportPhone: string;
  binNumber?: string;
}

interface PosThermalReceiptProps {
  receipt: PosReceiptData | null;
  isOpen: boolean;
  onNewSale: () => void;
  storeSettings?: PosReceiptStoreSettings;
}

function formatReceiptPhone(phone?: string): string {
  const trimmed = phone?.trim();
  if (!trimmed) return getDisplayPhoneNumber("international");
  if (/^880\d+$/.test(trimmed)) return `+${trimmed}`;
  return trimmed;
}

export function PosThermalReceipt({
  receipt,
  isOpen,
  onNewSale,
  storeSettings,
}: PosThermalReceiptProps) {
  const newSaleButtonRef = useRef<HTMLButtonElement>(null);
  const printButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen || !receipt) return;
    const frame = requestAnimationFrame(() => {
      printButtonRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen, receipt]);

  if (!receipt) return null;

  const handlePrint = () => {
    printThermalSlip("pos-thermal-receipt-memo");
  };

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      newSaleButtonRef.current?.focus();
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      printButtonRef.current?.focus();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const activeEl = document.activeElement;
      if (activeEl === newSaleButtonRef.current) return;
      if (activeEl instanceof HTMLElement && activeEl.dataset.slot === "dialog-close") return;
      e.preventDefault();
      handlePrint();
    }
  };

  const formattedDate = new Date(receipt.createdAt).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onNewSale()}>
      <DialogContent
        onKeyDown={handleDialogKeyDown}
        className="border-vl-white-500 rounded-brand w-full border bg-white p-6 shadow-xl sm:max-w-md"
      >
        <DialogHeader className="border-vl-white-400 border-b pb-3 print:hidden">
          <div className="flex items-center space-x-2.5">
            <div className="rounded-brand flex h-8 w-8 items-center justify-center border border-emerald-200 bg-emerald-50 text-emerald-600">
              <CheckCircle className="h-5 w-5" />
            </div>
            <DialogTitle className="font-heading text-vl-dark-900 text-base font-bold tracking-tight">
              Sale Complete — Cash Memo Ready
            </DialogTitle>
          </div>
        </DialogHeader>

        {/* Thermal Printable Memo Container */}
        <div
          id="pos-thermal-receipt-memo"
          className="print-area border-vl-white-500 bg-vl-white-100 text-vl-dark-900 rounded-brand space-y-2 border p-4.5 font-mono text-xs select-text"
        >
          {/* Header */}
          <div className="space-y-0.5 border-b border-dashed border-slate-400 pb-1.5 text-center">
            <div
              className="-mb-1.5 flex flex-col items-center justify-center"
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "-6px",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo/icon/vibelock_icon_black_transparent.svg"
                alt=""
                aria-hidden="true"
                className="h-10.5 w-auto object-contain"
                style={{
                  height: "42px",
                  width: "auto",
                  maxWidth: "100%",
                  display: "block",
                  objectFit: "contain",
                }}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo/wordmark/vibelock_wordmark_black_transparent.svg"
                alt={storeSettings?.storeName?.trim() || "VIBELOCK"}
                className="-mt-1 h-11.5 w-auto object-contain"
                style={{
                  height: "46px",
                  width: "auto",
                  maxWidth: "100%",
                  display: "block",
                  marginTop: "-4px",
                  objectFit: "contain",
                }}
              />
            </div>
            <p className="text-[10.5px] font-medium text-slate-700">
              {storeSettings?.legalBusinessName?.trim() || "Streetwear & Modern Apparel"}
            </p>
            <p className="text-[10.5px] text-slate-600">
              {storeSettings?.warehouseAddress?.trim() || "Outlet 01, Dhaka, Bangladesh"}
            </p>
            <p className="text-[10.5px] text-slate-600">
              Hotline: {formatReceiptPhone(storeSettings?.supportPhone)}
            </p>
            {storeSettings?.binNumber?.trim() && (
              <p className="text-[10px] text-slate-600">BIN: {storeSettings.binNumber.trim()}</p>
            )}
          </div>

          {/* Meta Info */}
          <div className="space-y-0.5 border-b border-dashed border-slate-400 py-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-slate-600">Invoice:</span>
              <span className="pl-2 text-right font-mono font-bold tabular-nums">
                {receipt.orderNumber}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-slate-600">Date:</span>
              <span className="pl-2 text-right">{formattedDate}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-slate-600">Cashier:</span>
              <span className="pl-2 text-right">{receipt.cashierName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-slate-600">Customer:</span>
              <span className="pl-2 text-right">
                {receipt.customerName}
                {receipt.customerPhone !== "N/A" ? ` (${receipt.customerPhone})` : ""}
              </span>
            </div>
          </div>

          {/* Items Table */}
          <div className="space-y-1.5 border-b border-dashed border-slate-400 py-1.5">
            <div className="flex justify-between border-b border-dotted border-slate-300 pb-1 text-[11px] font-bold uppercase">
              <span>Item</span>
              <span className="shrink-0 text-right">Amount</span>
            </div>

            {receipt.items.map((item, idx) => {
              const metaParts = [
                `${item.quantity} × ৳${item.unitPrice.toFixed(0)}`,
                item.size ? `Size: ${item.size}` : null,
                item.color ? item.color : null,
              ].filter(Boolean);
              const showSku = Boolean(item.sku && item.sku.trim() && item.sku !== item.name);

              return (
                <div key={idx} className="space-y-0.5 py-0.5">
                  <div className="text-xs leading-tight font-bold wrap-break-word text-slate-900">
                    {item.name}
                  </div>
                  <div className="flex items-baseline justify-between gap-2 text-[11px] text-slate-700">
                    <span className="pr-2 wrap-break-word">{metaParts.join(" | ")}</span>
                    <span className="shrink-0 text-right font-mono font-bold text-slate-900 tabular-nums">
                      ৳{item.lineTotal.toFixed(0)}
                    </span>
                  </div>
                  {showSku && (
                    <div className="font-mono text-[9px] text-slate-500">SKU: {item.sku}</div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Subtotal & Discounts */}
          <div className="space-y-0.5 border-b border-dashed border-slate-400 py-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-slate-700">Subtotal:</span>
              <span className="shrink-0 text-right font-mono font-bold tabular-nums">
                ৳{receipt.subtotal.toFixed(0)}
              </span>
            </div>

            {receipt.discount > 0 && (
              <div className="flex items-center justify-between gap-2 text-slate-700">
                <span className="shrink-0">Discount:</span>
                <span className="shrink-0 text-right font-mono tabular-nums">
                  -৳{receipt.discount.toFixed(0)}
                </span>
              </div>
            )}

            {typeof receipt.loyaltyPointsRedeemed === "number" &&
              receipt.loyaltyPointsRedeemed > 0 && (
                <div className="flex items-center justify-between gap-2 text-slate-700">
                  <span className="shrink-0">Loyalty Points:</span>
                  <span className="shrink-0 text-right font-mono tabular-nums">
                    {receipt.loyaltyPointsRedeemed} pts (-৳
                    {typeof receipt.loyaltyDiscountAmount === "number"
                      ? receipt.loyaltyDiscountAmount.toFixed(0)
                      : receipt.loyaltyPointsRedeemed}
                    )
                  </span>
                </div>
              )}
          </div>

          {/* Prominent Total Due */}
          <div className="flex items-center justify-between gap-2 border-b border-dashed border-slate-400 py-1.5">
            <span className="shrink-0 text-base font-black tracking-wide uppercase">
              TOTAL DUE:
            </span>
            <span className="shrink-0 text-right font-mono text-xl font-black tabular-nums">
              ৳{receipt.total.toFixed(0)}
            </span>
          </div>

          {/* Payment & Change */}
          <div className="space-y-0.5 border-b border-dashed border-slate-400 py-1.5 text-[11px]">
            {receipt.splits && receipt.splits.length > 0 ? (
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold tracking-wide text-slate-700 uppercase">
                  Tender Breakdown (Split):
                </div>
                {receipt.splits.map((s, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 pl-1">
                    <span className="pr-2">
                      {s.method === "BANGLA_QR" ? "Bangla QR" : s.method}
                      {s.reference ? ` (${s.reference})` : ""}:
                    </span>
                    <span className="shrink-0 text-right font-mono tabular-nums">
                      ৳{s.amount.toFixed(0)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 pt-0.5 font-semibold">
                  <span className="shrink-0">Total Tendered:</span>
                  <span className="shrink-0 text-right font-mono tabular-nums">
                    ৳{receipt.amountPaid.toFixed(0)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="shrink-0 text-slate-700">
                  Paid (
                  {receipt.paymentMethod === "BANGLA_QR" ? "Bangla QR" : receipt.paymentMethod}):
                </span>
                <span className="shrink-0 text-right font-mono font-bold tabular-nums">
                  ৳{receipt.amountPaid.toFixed(0)}
                </span>
              </div>
            )}

            {receipt.changeDue > 0 && (
              <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                <span className="shrink-0">Change Returned:</span>
                <span className="shrink-0 text-right font-mono font-bold tabular-nums">
                  ৳{receipt.changeDue.toFixed(0)}
                </span>
              </div>
            )}
          </div>

          {/* Footer Note */}
          <div className="space-y-1 pt-2 pb-1 text-center text-[10.5px] text-slate-600">
            <p>Exchange within 7 days with cash memo &amp; tags intact.</p>
            <p className="font-bold text-slate-900">Thank you for vibing with us!</p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="border-vl-white-400 flex items-center space-x-2.5 border-t pt-3 print:hidden">
          <Button
            ref={newSaleButtonRef}
            type="button"
            variant="outline"
            onClick={onNewSale}
            className="font-heading border-vl-white-500 hover:bg-vl-white-200 text-vl-dark-700 rounded-brand h-11 w-1/2 text-xs font-bold transition-colors"
          >
            <RotateCcw className="text-vl-dark-400 mr-1.5 h-4 w-4" />
            New Sale
          </Button>

          <Button
            ref={printButtonRef}
            type="button"
            onClick={handlePrint}
            className="bg-vl-cyan text-vl-dark-900 font-heading hover:bg-vl-cyan-400 rounded-brand flex h-11 w-1/2 items-center justify-center space-x-1.5 text-xs font-black transition-colors"
          >
            <Printer className="h-4 w-4" />
            <span>Print Receipt</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
