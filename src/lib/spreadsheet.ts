import "server-only";
import ExcelJS from "exceljs";

/**
 * قراءة وكتابة ملفات Excel (`.xlsx`) عبر exceljs (موافقة المالك 2026-11-21، جلسة 8.7) — بالسيرفر بس،
 * المكتبة ما بتنزل للمتصفح. هالملف ما بيعرف شي عن المنتجات أو الطلبات: بياخد ويرجّع خلايا.
 */

/** قيمة خلية بعد التبسيط: نص، رقم، تاريخ (خلية تاريخ بالـ Excel)، أو فاضية */
export type Cell = string | number | Date | null;

/**
 * أول ورقة بالملف ← صفوف من الخلايا (الصف الأول = العناوين)، لحد `maxRows` صف بعد العناوين.
 * صفوف فاضية بتضل (رقم الصف بالملف = index + 1). `total` = كل صفوف الورقة. null ← مش xlsx صالح.
 */
export async function readFirstSheet(
  bytes: Uint8Array,
  maxRows: number,
): Promise<{ rows: Cell[][]; total: number } | null> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    return null;
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) return { rows: [], total: 0 };

  const rows: Cell[][] = [];
  const total = sheet.actualRowCount === 0 ? 0 : sheet.rowCount;
  const last = Math.min(total, maxRows + 1);
  for (let r = 1; r <= last; r++) {
    const row = sheet.getRow(r);
    const cells: Cell[] = [];
    for (let c = 1; c <= row.cellCount; c++) cells.push(simplify(row.getCell(c).value));
    rows.push(cells);
  }
  return { rows, total };
}

/** فحص سريع قبل exceljs */
export function isZip(bytes: Uint8Array): boolean {
  // xlsx = ملف zip: PK\x03\x04
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03;
}

function simplify(value: ExcelJS.CellValue): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.trim() === "" ? null : value;
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return value;
  if ("richText" in value) return simplify(value.richText.map((p) => p.text).join(""));
  if ("formula" in value || "sharedFormula" in value) {
    const result = (value as ExcelJS.CellFormulaValue).result;
    if (result === undefined || typeof result === "object") {
      return result instanceof Date ? result : null;
    }
    return simplify(result);
  }
  if ("text" in value) return simplify(value.text);
  return null; // خطأ (#N/A…) أو نوع غريب
}

export type SheetColumn = { header: string; width?: number };

/**
 * ملف xlsx بورقة وحدة: عناوين بخط عريض، الورقة من اليمين لليسار، والصف الأول ثابت.
 * `highlight` = أرقام أعمدة (من 0) بلون تنبيه — عمود «المشكلة» بملف الأخطاء.
 */
export async function writeSheet(opts: {
  sheetName: string;
  columns: SheetColumn[];
  rows: (string | number | null)[][];
  highlight?: number[];
}): Promise<Uint8Array<ArrayBuffer>> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(opts.sheetName, {
    views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }],
  });
  sheet.columns = opts.columns.map((c) => ({ header: c.header, width: c.width ?? 18 }));
  sheet.getRow(1).font = { bold: true };
  for (const row of opts.rows) sheet.addRow(row);
  for (const col of opts.highlight ?? []) {
    sheet.getColumn(col + 1).eachCell((cell, rowNumber) => {
      if (rowNumber === 1) return;
      cell.font = { color: { argb: "FF8E1B0B" } };
    });
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
