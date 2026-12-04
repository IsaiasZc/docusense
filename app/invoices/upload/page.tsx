"use client";

import { useState } from "react";
import Link from "next/link";

async function convertPdfToImages(pdfFile: File): Promise<File[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await pdfFile.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
  const baseName = pdfFile.name.replace(/\.pdf$/i, "");
  const imageFiles: File[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2 });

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

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png")
    );

    if (!blob) {
      throw new Error(`Failed to convert page ${pageNum} to image.`);
    }

    const pageSuffix = pdf.numPages > 1 ? `_page_${pageNum}` : "";
    const imageFile = new File([blob], `${baseName}${pageSuffix}.png`, {
      type: "image/png",
    });
    imageFiles.push(imageFile);
  }

  return imageFiles;
}

export default function InvoiceUploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);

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
      setMessage(
        filesToProcess.length > 1
          ? `All ${filesToProcess.length} pages saved.`
          : "Invoice saved."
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
        <p className="text-sm text-slate-500">Invoices / Upload</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
          Upload invoice
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Upload an image or PDF of your invoice (pdf, png, jpeg, webp or gif) to
          extract its data.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-6 max-w-xl rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-600 file:mr-4 file:cursor-pointer file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
          />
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
                Review invoice
              </Link>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
