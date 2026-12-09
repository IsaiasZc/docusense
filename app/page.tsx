"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import StatusBadge from "@/components/StatusBadge";
import { downloadApprovedCsv } from "@/lib/document-csv";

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
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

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
  }, []);

  async function exportAll() {
    if (!window.confirm("Download all approved documents as CSV?")) return;
    setExporting(true);
    setExportError("");
    try {
      await downloadApprovedCsv();
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not export CSV.");
    } finally {
      setExporting(false);
    }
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

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportAll}
            disabled={exporting}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting ? "Exporting..." : "Export all approved (CSV)"}
          </button>
          <Link
            href="/invoices/upload"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
          >
            + Upload Document
          </Link>
        </div>
      </div>
      {exportError && <p role="alert" className="mb-4 text-sm text-red-700">{exportError}</p>}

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
