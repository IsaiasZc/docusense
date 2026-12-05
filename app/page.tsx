"use client";

import { useState } from "react";
import { ParsedObject } from "./api/extract/route";

export default function HomePage() {
    const [selectedFile, setSelectedFile] = useState<File | null>(null)
    const [records, setRecords] = useState<ParsedObject[]>([])
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [confirmWindowOpen, setConfirmWindowOpen] = useState(false)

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
                setRecords((prev) => [...prev, result.data])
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

    return(
        <main>
            {isLoading && <p>Extracting Document</p>}
            {error && <p role="alert">{error}</p>}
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
            <h1>Document Extractor</h1>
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
        </main>
    )
}