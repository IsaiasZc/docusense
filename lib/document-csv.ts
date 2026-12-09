import { supabase } from "@/lib/supabase";

const documentColumns = `
  id, file_name, doc_type,
  document_fields (field_name, value),
  line_items (position, description, quantity, unit_price, total)
`;

function csvCell(value: string | number | null | undefined) {
  const text = String(value ?? "");
  // Keep text from being evaluated as a spreadsheet formula.
  const safeText = /^[\s]*[=+@-]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)
    ? `'${text}`
    : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

export async function downloadApprovedCsv(documentId?: string) {
  const rows: (string | number | null | undefined)[][] = [];
  let lastId: string | undefined;

  while (true) {
    let query = supabase.from("documents").select(documentColumns)
      .eq("status", "approved").order("id").limit(100);
    if (documentId) query = query.eq("id", documentId);
    if (lastId) query = query.gt("id", lastId);

    const { data, error } = await query;
    if (error) throw new Error("Could not load approved documents.");
    if (!data.length) break;

    for (const doc of data) {
      const fields = new Map(doc.document_fields.map((field) => [field.field_name, field.value]));
      const items = doc.line_items.sort((first, second) => first.position - second.position);
      const details = [
        doc.id, doc.file_name, doc.doc_type, fields.get("vendor_name"),
        fields.get("date"), fields.get("subtotal"), fields.get("tax"),
        fields.get("total"), fields.get("item_quantity"),
      ];
      for (const item of items) {
        rows.push([...details, item.description, item.quantity, item.unit_price, item.total]);
      }
      if (!items.length) rows.push([...details, "", "", "", ""]);
    }

    if (documentId) break;
    lastId = data[data.length - 1].id;
  }

  if (!rows.length) throw new Error("No approved documents to export.");

  const headers = [
    "Document ID", "File name", "Document type", "Vendor", "Date", "Subtotal",
    "Tax", "Total", "Reported item quantity", "Item", "Quantity", "Unit price", "Item total",
  ];
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = documentId ? "approved-document.csv" : "approved-documents.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
