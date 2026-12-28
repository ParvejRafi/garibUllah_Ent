import { describe, expect, it } from "vitest";
import { buildPreview, TEMPLATE_EXAMPLES, TEMPLATE_HEADERS } from "./importProducts";
import { toCsv } from "./sheet";

const none = { names: [], barcodes: [], suppliers: [] };

describe("import preview", () => {
  it("accepts the template with its example rows", () => {
    const p = buildPreview([TEMPLATE_HEADERS, ...TEMPLATE_EXAMPLES], none);
    expect(p.missingColumns).toEqual([]);
    expect(p.rows).toHaveLength(2);
    expect(p.rows.every((r) => r.errors.length === 0)).toBe(true);
    expect(p.rows[0].data).toMatchObject({ name: "সিলিং ফ্যান ৫৬ ইঞ্চি", price: "2400.00", opening_qty: "10", opening_cost: "2000.00" });
    expect(p.rows[0].newSupplier).toBe(true);
  });

  it("understands English headings and Bengali digits", () => {
    const p = buildPreview([["Name", "Price", "Barcode"], ["বাল্ব", "১৫০", "123"]], none);
    expect(p.rows[0].errors).toEqual([]);
    expect(p.rows[0].data.price).toBe("150.00");
  });

  it("stops when a required column is missing", () => {
    const p = buildPreview([["ক্যাটাগরি", "ব্র্যান্ড"], ["ফ্যান", "X"]], none);
    expect(p.missingColumns).toEqual(["পণ্যের নাম", "বিক্রির দাম"]);
    expect(p.rows).toEqual([]);
  });

  it("marks the bad rows with the reason and the sheet line number", () => {
    const p = buildPreview(
      [
        TEMPLATE_HEADERS,
        ["", "100"],
        ["ভালো", "abc"],
        ["ঠিক", "100"],
        ["স্টক আছে দাম নেই", "50", "", "", "", "", "", "", "5", ""],
      ],
      none,
    );
    expect(p.rows.map((r) => r.line)).toEqual([2, 3, 4, 5]);
    expect(p.rows[0].errors.join()).toContain("নাম নেই");
    expect(p.rows[1].errors.join()).toContain("দাম ঠিক নেই");
    expect(p.rows[2].errors).toEqual([]);
    expect(p.rows[3].errors.join()).toContain("কেনা দামও");
  });

  it("catches duplicates in the file and against existing products", () => {
    const p = buildPreview(
      [
        TEMPLATE_HEADERS,
        ["ফ্যান", "100", "", "", "", "", "111"],
        ["ফ্যান", "100", "", "", "", "", "222"],
        ["আরেকটা", "100", "", "", "", "", "111"],
        ["আগের পণ্য", "100", "", "", "", "", "333"],
        ["নতুন", "100", "", "", "", "", "999"],
      ],
      { names: ["আগের পণ্য"], barcodes: ["999"], suppliers: [] },
    );
    expect(p.rows[1].errors.join()).toContain("একই নাম");
    expect(p.rows[2].errors.join()).toContain("একই বারকোড");
    expect(p.rows[3].errors.join()).toContain("আগেই আছে");
    expect(p.rows[4].errors.join()).toContain("বারকোড দিয়ে আরেকটি");
    expect(p.rows[0].errors).toEqual([]);
  });

  it("skips empty lines and knows existing suppliers", () => {
    const p = buildPreview(
      [TEMPLATE_HEADERS, ["", ""], ["পণ্য", "10", "", "", "", "", "", "রহমান ট্রেডার্স"]],
      { names: [], barcodes: [], suppliers: ["রহমান ট্রেডার্স"] },
    );
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0].newSupplier).toBe(false);
  });
});

describe("csv export", () => {
  it("starts with a BOM, quotes commas and quotes", () => {
    const csv = toCsv(["নাম", "দাম"], [["ফ্যান, বড়", 100], ['বাল্ব "১২ ওয়াট"', null]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"ফ্যান, বড়",100');
    expect(csv).toContain('"বাল্ব ""১২ ওয়াট""",');
  });
});
