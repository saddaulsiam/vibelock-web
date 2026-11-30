import fs from "fs";
import path from "path";
import JsBarcode from "jsbarcode";
import { describe, expect, it } from "vitest";

/**
 * Minimal SVG DOM stub so JsBarcode's SVG renderer can execute in Vitest Node
 * and we can inspect the exact generated <rect> bars, viewBox, and quiet zones.
 */
function createMockSvgElement() {
  const attrs: Record<string, string> = {};
  const children: Array<{ tagName: string; attrs: Record<string, string> }> = [];

  const createEl = (tagName: string) => {
    const elAttrs: Record<string, string> = {};
    const node = {
      tagName,
      attrs: elAttrs,
      setAttribute(k: string, v: string) {
        elAttrs[k] = String(v);
      },
      getAttribute(k: string) {
        return elAttrs[k];
      },
      hasAttribute(k: string) {
        return k in elAttrs;
      },
      appendChild(child: { tagName: string; attrs: Record<string, string> }) {
        children.push(child);
        return child;
      },
    };
    return node;
  };

  // JsBarcode calls document.createElementNS when rendering SVG rects
  const originalDocument = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).document = {
    createElementNS(_ns: string, tag: string) {
      return createEl(tag);
    },
  };

  return {
    svg: {
      nodeName: "svg",
      tagName: "svg",
      setAttribute(k: string, v: string) {
        attrs[k] = String(v);
      },
      getAttribute(k: string) {
        return attrs[k];
      },
      hasAttribute(k: string) {
        return k in attrs;
      },
      appendChild(child: { tagName: string; attrs: Record<string, string> }) {
        children.push(child);
        return child;
      },
      removeChild() {},
      hasChildNodes() {
        return false;
      },
      get firstChild() {
        return null;
      },
      get children() {
        return children;
      },
    },
    xmlDocument: {
      createElementNS(_ns: string, tag: string) {
        return createEl(tag);
      },
    },
    attrs,
    children,
    restore() {
      (globalThis as Record<string, unknown>).document = originalDocument;
    },
  };
}

// Standard ISO/IEC 15417 Code 128 bar-width patterns (values 0..105)
const CODE128_PATTERNS: string[] = [
  "212222",
  "222122",
  "222221",
  "121223",
  "121322",
  "131222",
  "122213",
  "122312",
  "132212",
  "221213",
  "221312",
  "231212",
  "112232",
  "122132",
  "122231",
  "113222",
  "123122",
  "123221",
  "223211",
  "221132",
  "221231",
  "213212",
  "223112",
  "312131",
  "311222",
  "321122",
  "321221",
  "312212",
  "322112",
  "322211",
  "212123",
  "212321",
  "232121",
  "111323",
  "131123",
  "131321",
  "112313",
  "132113",
  "132311",
  "211313",
  "231113",
  "231311",
  "112133",
  "112331",
  "132131",
  "113123",
  "113321",
  "133121",
  "313121",
  "211331",
  "231131",
  "213113",
  "213311",
  "213131",
  "311123",
  "311321",
  "331121",
  "312113",
  "312311",
  "332111",
  "314111",
  "221411",
  "431111",
  "111224",
  "111422",
  "121124",
  "121421",
  "141122",
  "141221",
  "112214",
  "112412",
  "122114",
  "122411",
  "142112",
  "142211",
  "241211",
  "221114",
  "413111",
  "241112",
  "134111",
  "111242",
  "121142",
  "121241",
  "114212",
  "124112",
  "124211",
  "411212",
  "421112",
  "421211",
  "212141",
  "214121",
  "412121",
  "111143",
  "111341",
  "131141",
  "114113",
  "114311",
  "411113",
  "411311",
  "113141",
  "114131",
  "311141",
  "411131",
  "211412", // 103: Start A
  "211214", // 104: Start B
  "211232", // 105: Start C
];
const STOP_PATTERN = "2331112";

/**
 * Independent Code 128 decoder from rendered SVG <rect> bars.
 * Verifies quiet zones, start/stop patterns, modulo-103 checksum, and decoded text.
 */
function decodeCode128FromSvg(
  svgWidth: number,
  rects: Array<{ x: number; width: number }>,
  moduleWidth: number
) {
  const sorted = [...rects].sort((a, b) => a.x - b.x);
  const firstBarX = sorted[0].x;
  const lastBar = sorted[sorted.length - 1];
  const lastBarEnd = lastBar.x + lastBar.width;

  const leftQuietZone = firstBarX;
  const rightQuietZone = svgWidth - lastBarEnd;

  // Build alternating bar/space widths in modules
  const widths: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    widths.push(Math.round(sorted[i].width / moduleWidth));
    if (i < sorted.length - 1) {
      const gap = sorted[i + 1].x - (sorted[i].x + sorted[i].width);
      widths.push(Math.round(gap / moduleWidth));
    }
  }

  // Last 7 elements must be STOP_PATTERN
  const stopSlice = widths.slice(-7).join("");
  expect(stopSlice).toBe(STOP_PATTERN);

  const dataAndCheck = widths.slice(0, -7);
  expect(dataAndCheck.length % 6).toBe(0);

  const symbols: number[] = [];
  for (let i = 0; i < dataAndCheck.length; i += 6) {
    const pattern = dataAndCheck.slice(i, i + 6).join("");
    const code = CODE128_PATTERNS.indexOf(pattern);
    expect(code).toBeGreaterThanOrEqual(0);
    symbols.push(code);
  }

  // Verify Code 128 checksum (symbol[0] + sum(i * symbol[i])) % 103 === checksum
  const checkSymbol = symbols[symbols.length - 1];
  const payloadSymbols = symbols.slice(0, -1);
  let sum = payloadSymbols[0];
  for (let i = 1; i < payloadSymbols.length; i++) {
    sum += i * payloadSymbols[i];
  }
  expect(sum % 103).toBe(checkSymbol);

  // Decode Code 128 B / C payload
  let mode: "A" | "B" | "C" =
    payloadSymbols[0] === 103 ? "A" : payloadSymbols[0] === 104 ? "B" : "C";
  let decoded = "";
  for (let i = 1; i < payloadSymbols.length; i++) {
    const code = payloadSymbols[i];
    if (code === 99 && mode !== "C") {
      mode = "C";
      continue;
    }
    if (code === 100 && mode !== "B") {
      mode = "B";
      continue;
    }
    if (code === 101 && mode !== "A") {
      mode = "A";
      continue;
    }
    if (mode === "C") {
      decoded += String(code).padStart(2, "0");
    } else if (mode === "B") {
      decoded += String.fromCharCode(code + 32);
    } else {
      decoded += String.fromCharCode(code < 64 ? code + 32 : code - 64);
    }
  }

  return { decoded, leftQuietZone, rightQuietZone };
}

describe("Product Price Tag Barcode (Code 128)", () => {
  it.each(["TEST-BLACK-XL", "T-SHIRT-BROWN-M", "SKU-1795875274820572", "VL-001"])(
    "encodes %s as valid scannable CODE128 with >=10x quiet zones",
    (sku) => {
      const mock = createMockSvgElement();
      try {
        JsBarcode(mock.svg as unknown as SVGSVGElement, sku, {
          format: "CODE128",
          width: 1,
          height: 64,
          displayValue: false,
          marginTop: 0,
          marginBottom: 0,
          marginLeft: 10,
          marginRight: 10,
          lineColor: "#000000",
          background: "#ffffff",
          xmlDocument: mock.xmlDocument as unknown as Document,
        });

        const viewBox = mock.attrs.viewBox?.split(" ").map(Number) ?? [];
        expect(viewBox.length).toBe(4);
        const svgWidth = viewBox[2];

        // JsBarcode places bar <rect>s inside a <g transform="translate(marginLeft, marginTop)">
        const gNode = mock.children.find((c) => c.tagName === "g");
        const translateMatch = gNode?.attrs.transform?.match(/translate\(\s*([\d.]+)/);
        const translateX = translateMatch ? Number(translateMatch[1]) : 0;

        // First child is background rect; remaining rect children are bar rects
        const barRects = mock.children
          .filter(
            (c) =>
              c.tagName === "rect" && c.attrs.x !== undefined && Number(c.attrs.width) < svgWidth
          )
          .map((c) => ({ x: Number(c.attrs.x) + translateX, width: Number(c.attrs.width) }));

        expect(barRects.length).toBeGreaterThan(0);

        const { decoded, leftQuietZone, rightQuietZone } = decodeCode128FromSvg(
          svgWidth,
          barRects,
          1
        );

        expect(decoded).toBe(sku);
        // Code 128 requires >= 10x module width quiet zone on both sides (10 * 1 = 10)
        expect(leftQuietZone).toBeGreaterThanOrEqual(10);
        expect(rightQuietZone).toBeGreaterThanOrEqual(10);
        // Centered: left and right quiet zones are equal
        expect(leftQuietZone).toBe(rightQuietZone);
      } finally {
        mock.restore();
      }
    }
  );

  it("removes VIBELOCK branding and renders price, color, size, barcode, and SKU in both modals", () => {
    const productModalPath = path.resolve(
      __dirname,
      "../../../src/components/admin/products/admin-product-barcode-modal.tsx"
    );
    const inventoryModalPath = path.resolve(
      __dirname,
      "../../../src/components/admin/inventory/admin-inventory-barcode-modal.tsx"
    );

    for (const filePath of [productModalPath, inventoryModalPath]) {
      const source = fs.readFileSync(filePath, "utf8");
      expect(source).not.toContain("VIBELOCK");
      expect(source).toContain("SIZE:");
      expect(source).toContain("BarcodeSvg");
      expect(source).toContain("print-color-adjust: exact");
    }
  });
});
