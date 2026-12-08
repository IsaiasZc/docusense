"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import StatusBadge from "@/components/StatusBadge";
import { ParsedObject } from "./api/extract/route";

interface DocumentRecord {
  id: string;
  file_name: string;
  doc_type: string;
  status: string;
  created_at: string;
}

export default function Dashboard() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [records, setRecords] = useState<ParsedObject[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmWindowOpen, setConfirmWindowOpen] = useState(false)

  useEffect(() => {
    async function fetchDocuments() {
      setLoading(true);
      const { data, error } = await supabase
        .from("documents")
        .select("id, file_name, doc_type, status, created_at")
        .order("created_at", { ascending: false });

      if (error) {
        setDashboardError("Failed to load documents from Supabase.");
      } else {
        setDashboardError(null);
        setDocuments(data ?? []);
      }
      setLoading(false);
    }

    fetchDocuments();
  }, [refreshCount]);

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
        e.preventDefault()
        if (!selectedFile) {
            setError("There was an error"); 
            return; 
        }
        setIsLoading(true);
        setError(null);

        try{
            const formData = new FormData();
            formData.append("file", selectedFile);

            const res = await fetch("/api/extract", {method: "POST", body: formData});
            const result = await res.json();

            if (!res.ok || ! result.success) {
                setError(result.error ?? "There was a failure in extracting the info.")
            } else {
                setRecords((prev) => [...prev, result.data]);
                setRefreshCount((prev) => prev + 1)
            }
        } catch {
            setError("There was an error with extracting the info")
        } finally {
            setIsLoading(false);
        }
    }

        function escapeCsv(value: string | number | null | undefined): string {
        if (value === null || value === undefined) {
            return "";
        }
        const text = String(value);
        const escaped = text.replace(/"/g, '""');
        if (/[",\r\n]/.test(escaped)) {
            return `"${escaped}"`;
        }
        return escaped;
    }

    function downloadCSV() {
        if (records.length === 0) {
            return;
        }
        const headers = [
            "vendorName",
            "date_of_purchase",
            "items",
            "item_quantity",
            "sub_total",
            "tax",
            "total_price"
        ];

        const downloadRows = records.map((record) => {
            const itemsSummary = record.items
                .map(
                    (item) =>
                        `Name: ${item.name} Quantity: ${item.quantity} Unit Price: ${item.unit_price} Total: ${item.line_total}`
            )
            .join(" | ");

            const cells = [
                record.vendorName,
                record.date_of_purchase,
                itemsSummary,
                record.item_quantity,
                record.sub_total,
                record.tax,
                record.total_price
            ];
            return cells.map(escapeCsv).join(",");
        });
        const csvContent = [headers.map(escapeCsv).join(","), ...downloadRows].join("\n");
        const blob = new Blob([csvContent], {type: "text/csv;charset=utf-8;"});
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "extracted-document.csv";

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

    };

    function handleOpenConfirmWindow() {
        if (records.length === 0) {
            return;
        }
        setConfirmWindowOpen(true);
    }

    function handleConfirmYes() {
        setConfirmWindowOpen(false);
        downloadCSV();
    }

    function handleConfirmNo() {
        setConfirmWindowOpen(false);
    }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            View all uploaded invoices and track their review status.
          </p>
        </div>

        <Link
          href="/invoices/upload"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
        >
          + Upload Document
        </Link>
      </div>
      <h2>CSV Download</h2>
      <p>Select your file below by selecting 'Choose File' to see the raw JSON data to download as a CSV</p>

      {isLoading && <p>Extracting Document</p>}
      {error && <p role="alert">
        {error}
      </p>}

      {records.length > 0 && (
                <section>
                    <h2>Extracted Docs</h2>
                    <ul>
                        {records.map((record, index) => (
                            <li key={index}>
                                <pre>{JSON.stringify(record, null, 2)}</pre>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

      <form onSubmit={handleSubmit}>
                <input type="file" accept="image/*" onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}></input>
                <button type="submit">Submit File</button>
            </form>

            {records.length > 0 && (
                <button type="button" onClick={handleOpenConfirmWindow}>
                    Download CSV
                </button>
            )}

            {confirmWindowOpen && (
                <div>
                    <p>Is the information correct?</p>
                    <button type="button" onClick={handleConfirmYes}>Yes</button>
                    <button type="button" onClick={handleConfirmNo}>No</button>
                </div>
            )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading documents...
        </div>
      ) : dashboardError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {dashboardError}
        </div>
      ) : documents.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm text-slate-600">No documents uploaded yet.</p>
          <Link
            href="/invoices/upload"
            className="mt-3 inline-block text-sm font-medium text-blue-600 hover:underline"
          >
            Upload your first invoice
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase text-slate-500">
              <tr>
                <th className="px-6 py-3.5">File name</th>
                <th className="px-6 py-3.5">Type</th>
                <th className="px-6 py-3.5">Uploaded</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {documents.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50/80">
                  <td className="px-6 py-4 font-medium text-slate-900">
                    {doc.file_name}
                  </td>
                  <td className="px-6 py-4 capitalize text-slate-600">
                    {doc.doc_type || "Invoice"}
                  </td>
                  <td className="px-6 py-4 text-slate-500">
                    {doc.created_at
                      ? new Date(doc.created_at).toLocaleDateString()
                      : "-"}
                  </td>
                  <td className="px-6 py-4">
                    <StatusBadge status={doc.status} />
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link
                      href="/invoices/review"
                      className="font-medium text-blue-600 hover:underline"
                    >
                      Review
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
