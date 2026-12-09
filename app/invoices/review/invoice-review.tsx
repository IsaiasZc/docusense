"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { downloadApprovedCsv } from "@/lib/document-csv";

type Invoice = { id: string; file_name: string; file_path: string; status: string; doc_type: string };

// Field names shared with the rest of the team
const FIELDS = [
  { name: "vendor_name", label: "Vendor", type: "text" },
  { name: "date", label: "Date", type: "date" },
  { name: "subtotal", label: "Subtotal", type: "number" },
  { name: "tax", label: "Tax", type: "number" },
  { name: "total", label: "Total", type: "number" },
  { name: "item_quantity", label: "Reported item quantity", type: "text" },
];

const ITEM_FIELDS = [
  { name: "description", label: "Description", type: "text" },
  { name: "quantity", label: "Quantity", type: "number" },
  { name: "unit_price", label: "Unit price", type: "number" },
  { name: "total", label: "Item total", type: "number" },
] as const;

type ItemField = (typeof ITEM_FIELDS)[number]["name"];
type Item = { id: string } & Record<ItemField, string>;

const inputClass =
  "mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";
const labelClass = "block text-sm font-medium text-slate-700";

// The AI may return dates as dd/mm/yyyy, but <input type="date"> only accepts yyyy-mm-dd
function fixDate(value: string) {
  const m = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : value;
}

export function InvoiceReview() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [message, setMessage] = useState("Loading documents...");
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    async function loadInvoices() {
      const { data, error } = await supabase
        .from("documents")
        .select("id,file_name,file_path,status,doc_type")
        .in("doc_type", ["invoice", "receipt"])
        .in("status", ["pending_review", "approved"])
        .order("created_at", { ascending: false });
      if (error) return setMessage("Could not load documents.");
      setInvoices(data ?? []);
      setMessage(data?.length ? "" : "No documents are available.");
    }
    loadInvoices();
  }, []);

  async function selectInvoice(invoice: Invoice) {
    setSelected(invoice);
    setBusy(true);
    setReady(false);
    setDirty(false);
    setValues({});
    setItems([]);
    setStatus("Loading document...");
    try {
      const { data, error } = await supabase
        .from("documents")
        .select("status, document_fields(field_name,ai_value,value), line_items(id,position,description,quantity,unit_price,total)")
        .eq("id", invoice.id)
        .single();
      if (error) throw error;

      const loaded: Record<string, string> = {};
      for (const field of data.document_fields) {
        const storedValue = data.status === "approved" ? field.value : field.value ?? field.ai_value;
        const text = storedValue ?? "";
        loaded[field.field_name] = field.field_name === "date" ? fixDate(text) : text;
      }
      setSelected({ ...invoice, status: data.status });
      setValues(loaded);
      setItems(data.line_items.sort((first, second) => first.position - second.position).map((item) => ({
        id: item.id,
        description: item.description ?? "",
        quantity: String(item.quantity ?? ""),
        unit_price: String(item.unit_price ?? ""),
        total: String(item.total ?? ""),
      })));
      setReady(true);
      setStatus("");
    } catch {
      setStatus("Could not load the extracted fields and items.");
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!selected || !ready || busy) return;
    setBusy(true);
    setStatus("Saving...");
    try {
      const { error } = await supabase.rpc("approve_document_review", {
        review_document_id: selected.id,
        review_fields: FIELDS.map((field) => ({
          field_name: field.name,
          value: values[field.name] || null,
        })),
        review_items: items.map((item) => ({
          id: item.id,
          description: item.description.trim() || null,
          quantity: item.quantity || null,
          unit_price: item.unit_price || null,
          total: item.total || null,
        })),
      });
      if (error) throw error;

      setSelected({ ...selected, status: "approved" });
      setInvoices((current) => current.map((invoice) => (
        invoice.id === selected.id ? { ...invoice, status: "approved" } : invoice
      )));
      setDirty(false);
      setStatus("Document approved.");
    } catch {
      setStatus("Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const canExport = ready && !dirty && selected?.status === "approved";

  async function exportDocument() {
    if (!selected || !canExport || busy) return;
    if (!window.confirm("Download this approved document as CSV?")) return;

    setBusy(true);
    setStatus("Exporting...");
    try {
      await downloadApprovedCsv(selected.id);
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not export CSV.");
    } finally {
      setBusy(false);
    }
  }

  // Public URL of the file in the "documents" storage bucket
  const previewUrl = selected
    ? supabase.storage.from("documents").getPublicUrl(selected.file_path).data.publicUrl
    : "";

  return (
    <>
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-semibold">Available documents</h2>
        {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
        <ul className="mt-3 divide-y divide-slate-100">
          {invoices.map((invoice) => (
            <li key={invoice.id}>
              <button
                type="button"
                onClick={() => selectInvoice(invoice)}
                disabled={busy}
                className={`flex w-full flex-wrap justify-between gap-2 px-2 py-3 text-left text-sm hover:bg-slate-50 ${selected?.id === invoice.id ? "bg-blue-50" : ""}`}
              >
                <span>
                  <span className="mr-2 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {invoice.doc_type === "receipt" ? "Receipt" : "Invoice"}
                  </span>
                  {invoice.file_name}
                </span>
                <span className="text-slate-500">{invoice.status.replaceAll("_", " ")}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-semibold">Document preview</h2>
          <div className="mt-5 flex min-h-72 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50 text-center sm:min-h-96">
            {selected ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt={selected.file_name} className="max-h-96 w-full object-contain" />
            ) : (
              <p className="px-5 text-sm font-medium text-slate-600">Select a document to see it here</p>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-semibold">Document details</h2>
          <p className="mt-1 text-sm text-slate-500">
            {selected ? "Review and correct the fields, then approve." : "Select a document to edit its fields."}
          </p>
          <fieldset disabled={!ready || busy} className="mt-6 grid gap-5 sm:grid-cols-2">
            {FIELDS.map((f) => {
              const missing = ready && !values[f.name];
              return (
              <label key={f.name} className={labelClass}>
                {f.label}
                <input
                  className={missing ? inputClass.replace("border-slate-300", "border-red-500").replace("focus:border-blue-600", "focus:border-red-500") : inputClass}
                  type={f.type}
                  step={f.type === "number" ? "0.01" : undefined}
                  value={values[f.name] ?? ""}
                  onChange={(e) => {
                    setValues({ ...values, [f.name]: e.target.value });
                    setDirty(true);
                  }}
                />
                {missing && <span className="mt-1 block text-xs text-red-600">Missing value</span>}
              </label>
              );
            })}
          </fieldset>
          {ready && (
            <fieldset disabled={busy} className="mt-6 space-y-3">
              <legend className="font-semibold">Line items</legend>
              {!items.length && <p className="text-sm text-slate-600">No items were extracted.</p>}
              {items.map((item, index) => (
                <fieldset key={item.id} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
                  <legend className="px-1 text-sm font-medium">Item {index + 1}</legend>
                  {ITEM_FIELDS.map((field) => (
                    <label key={field.name} className={labelClass}>
                      {field.label}
                      <input
                        className={inputClass}
                        type={field.type}
                        step={field.type === "number" ? "any" : undefined}
                        value={item[field.name]}
                        onChange={(event) => {
                          const value = event.target.value;
                          setItems((current) => current.map((row) => (
                            row.id === item.id ? { ...row, [field.name]: value } : row
                          )));
                          setDirty(true);
                        }}
                      />
                    </label>
                  ))}
                </fieldset>
              ))}
            </fieldset>
          )}
          <div className="mt-8 flex flex-wrap items-center justify-end gap-4 border-t border-slate-200 pt-5">
            <p role="status" className="text-sm text-slate-600">{status}</p>
            <button
              type="button"
              onClick={exportDocument}
              disabled={!canExport || busy}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={approve}
              disabled={!ready || busy}
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              Save &amp; approve
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
