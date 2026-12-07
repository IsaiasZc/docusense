"use client";

import { useState } from "react";
import Link from "next/link";

const labelClass = "block text-sm font-medium text-slate-700";
const ACCEPTED = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
];

async function convertPdfToImages(pdfFile: File): Promise<File[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await pdfFile.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
  const baseName = pdfFile.name.replace(/\.pdf$/i, "");
  const imageFiles: File[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);

    // Keep max width at 1600px so the image is not too big
    const baseViewport = page.getViewport({ scale: 1 });
    const MAX_WIDTH = 1600;
    const scale = Math.min(2, MAX_WIDTH / baseViewport.width);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not create canvas context to render PDF page.");
    }

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({
      canvasContext: context,
      viewport,
      canvas,
    }).promise;

    // Save as JPEG (80% quality) for a smaller file size
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.8)
    );

    if (!blob) {
      throw new Error(`Failed to convert page ${pageNum} to image.`);
    }

    const pageSuffix = pdf.numPages > 1 ? `_page_${pageNum}` : "";
    const imageFile = new File([blob], `${baseName}${pageSuffix}.jpg`, {
      type: "image/jpeg",
    });
    imageFiles.push(imageFile);
  }

  return imageFiles;
}

export default function InvoiceUploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [docType, setDocType] = useState("invoice");
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);

  // Used by both the file input and the drop zone
  function pickFile(picked: File | undefined) {
    setSaved(false);
    if (!picked) return;
    const isPdf =
      picked.type === "application/pdf" ||
      picked.name.toLowerCase().endsWith(".pdf");
    if (!ACCEPTED.includes(picked.type) && !isPdf) {
      setFile(null);
      return setMessage(
        "Only pdf, png, jpeg, webp or gif files are accepted."
      );
    }
    setFile(picked);
    setMessage("");
  }

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return setMessage("Choose a file first.");

    setSaved(false);
    try {
      let filesToProcess: File[] = [file];

      if (
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
      ) {
        setMessage("Converting PDF to image...");
        filesToProcess = await convertPdfToImages(file);
      }

      for (let i = 0; i < filesToProcess.length; i++) {
        const currentFile = filesToProcess[i];
        setMessage(
          filesToProcess.length > 1
            ? `Extracting data from page ${i + 1} of ${filesToProcess.length}...`
            : "Extracting data..."
        );

        const formData = new FormData();
        formData.append("file", currentFile);
        formData.append("doc_type", docType);

        const res = await fetch("/api/extract", {
          method: "POST",
          body: formData,
        });
        const result = await res.json();

        if (!res.ok || !result.success) {
          return setMessage(result.error ?? "Something went wrong.");
        }
      }

      setSaved(true);
      const label = docType === "receipt" ? "Receipt" : "Invoice";
      setMessage(
        filesToProcess.length > 1
          ? `All ${filesToProcess.length} pages saved.`
          : `${label} saved.`
      );
    } catch (err) {
      console.error(err);
      setMessage("Could not process the file or reach the server.");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center px-5 py-5 sm:px-8">
          <span
            aria-hidden="true"
            className="mr-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white"
          >
            D
          </span>
          <span className="text-lg font-semibold tracking-tight">DocuSense</span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        <p className="text-sm text-slate-500">Documents / Upload</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
          Upload document
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Upload an image or PDF of your invoice or receipt (pdf, png, jpeg,
          webp or gif) to extract its data.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-6 max-w-xl rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <label className={labelClass}>
            Document type
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            >
              <option value="invoice">Invoice</option>
              <option value="receipt">Receipt</option>
            </select>
          </label>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pickFile(e.dataTransfer.files[0]);
            }}
            className={`mt-5 rounded-lg border-2 border-dashed p-6 text-center ${
              dragging
                ? "border-blue-600 bg-blue-50"
                : "border-slate-300 bg-slate-50"
            }`}
          >
            <p className="text-sm font-medium text-slate-700">
              Drag and drop a file here
            </p>
            <p className="mt-1 text-sm text-slate-500">or choose a file</p>
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => pickFile(e.target.files?.[0])}
              className="mt-3 block w-full text-sm text-slate-600 file:mr-4 file:cursor-pointer file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
            />
            <p className="mt-3 text-sm text-slate-600">
              {file ? `Selected: ${file.name}` : "No file selected"}
            </p>
          </div>
          <div className="mt-5 flex items-center gap-4">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              Upload
            </button>
            {message && <p className="text-sm text-slate-600">{message}</p>}
            {saved && (
              <Link
                href="/invoices/review"
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                Review document
              </Link>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
