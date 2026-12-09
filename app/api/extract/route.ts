import { z } from "zod";
import { OpenAI } from "openai";
import { NextResponse } from "next/server";
import { zodResponseFormat } from "openai/helpers/zod";
import { supabase } from "@/lib/supabase";

// Defines the object that will be extracted using the API
const ExtractedObject = z.object({
    vendorName: z.string(),
    date_of_purchase: z.string().nullable(),
    items: z.array(z.object({
        name: z.string(),
        quantity: z.number(),
        unit_price: z.number(),
        line_total: z.number()
    })),
    item_quantity: z.string(),
    sub_total: z.string().nullable(),
    tax: z.string().nullable(),
    total_price: z.string()
});

// Calls the API and gives the necessary info for it to work
const apiCall = new OpenAI({
    apiKey: process.env.API_KEY,
    baseURL: process.env.ENDPOINT
});

export async function POST(req: Request) {
    const formData = await req.formData();
    const file = formData.get("file");
    // Only "invoice" and "receipt" are allowed, anything else becomes "invoice"
    const docType = formData.get("doc_type") === "receipt" ? "receipt" : "invoice";

    if (!file || !(file instanceof File)) {
        return NextResponse.json(
            { success: false, error: "No valid file was uploaded" },
            { status: 400 }
        );
    }

    try {
        const bytes = Buffer.from(await file.arrayBuffer());
        const base64 = bytes.toString("base64");
        const dataURL = `data:${file.type};base64,${base64}`;

        const response = await apiCall.chat.completions.create({
            model: "gpt-6-luna",
            messages: [
                { role: "system", content: "You are an expert at parsing documents and pulling out the necessary info" },
                {
                    role: "user",
                    content: [
                        {
                            type: "text",
                            text: `Extract and pull out all of the ${docType} fields from this image. You need to pull each item with its name, quantity, unit price per item and the total price of the quantity of those items and return quantity, unit_price, and line_total as plain numbers without a comma or $ sign. If there is no quantity on the item then assume that the item only has a quantity of 1`
                        },
                        {
                            type: "image_url",
                            image_url: {
                                url: dataURL,
                            },
                        },
                    ],
                },
            ],
            response_format: zodResponseFormat(ExtractedObject, "response")
        });

        const rawContent = response.choices[0]?.message?.content;

        if (!rawContent) {
            return NextResponse.json(
                { success: false, error: "An empty response was returned" },
                { status: 500 }
            );
        }

        const parsedData = ExtractedObject.safeParse(JSON.parse(rawContent));

        if (!parsedData.success) {
            return NextResponse.json(
                { success: false, error: "There was an error validating the data" },
                { status: 422 }
            );
        }

        const extracted = parsedData.data;

        // 1. Upload the original file to the 'documents' bucket
        // The file name is sanitized so special characters don't break the storage path
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const filePath = `uploads/${Date.now()}_${safeName}`;
        const { error: uploadError } = await supabase.storage
            .from("documents")
            .upload(filePath, bytes, {
                contentType: file.type,
                upsert: false,
            });

        if (uploadError) {
            console.error("Storage upload error:", uploadError);
            return NextResponse.json(
                { success: false, error: "Failed to upload file to storage" },
                { status: 500 }
            );
        }

        // 2. Insert a record into the 'documents' table
        const { data: docRecord, error: docError } = await supabase
            .from("documents")
            .insert({
                doc_type: docType,
                file_name: file.name,
                file_path: filePath,
                status: "processing",
            })
            .select("id")
            .single();

        if (docError || !docRecord) {
            console.error("Database insert error (documents):", docError);
            // Rollback: remove the uploaded file so it doesn't stay orphaned
            await supabase.storage.from("documents").remove([filePath]);
            return NextResponse.json(
                { success: false, error: "Failed to save document metadata" },
                { status: 500 }
            );
        }

        
        // 3. Save the extracted fields in 'document_fields'
        const fieldsToInsert = [
            { document_id: docRecord.id, field_name: "vendor_name", ai_value: extracted.vendorName, value: extracted.vendorName },
            { document_id: docRecord.id, field_name: "date", ai_value: extracted.date_of_purchase, value: extracted.date_of_purchase },
            { document_id: docRecord.id, field_name: "item_quantity", ai_value: extracted.item_quantity, value: extracted.item_quantity },
            { document_id: docRecord.id, field_name: "subtotal", ai_value: extracted.sub_total, value: extracted.sub_total },
            { document_id: docRecord.id, field_name: "tax", ai_value: extracted.tax, value: extracted.tax },
            { document_id: docRecord.id, field_name: "total", ai_value: extracted.total_price, value: extracted.total_price },
        ];

        const { error: fieldsError } = await supabase
            .from("document_fields")
            .insert(fieldsToInsert);

        if (fieldsError) {
            console.error("Database insert error (document_fields):", fieldsError);
            // Rollback: remove the document row and the uploaded file
            await supabase.from("documents").delete().eq("id", docRecord.id);
            await supabase.storage.from("documents").remove([filePath]);
            return NextResponse.json(
                { success: false, error: "Failed to save extracted fields" },
                { status: 500 }
            );
        }

        const lineItems = extracted.items.map((item, index) => ({
            document_id: docRecord.id,
            position: index,
            description: item.name,
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
            total: Number(item.line_total)
        }));

        if (lineItems.length > 0) {
            const { error: itemsError } = await supabase
                .from("line_items")
                .insert(lineItems);

            if (itemsError) {
                console.error("Database insert error (line_items):", itemsError);
                await supabase.from("documents").delete().eq("id", docRecord.id);
                await supabase.storage.from("documents").remove([filePath]);
                return NextResponse.json(
                    { success: false, error: "Failed to save line items" },
                    { status: 500 }
                );
            }
        }

        const { error: statusError } = await supabase
            .from("documents")
            .update({ status: "pending_review" })
            .eq("id", docRecord.id);

        if (statusError) {
            console.error("Database update error (documents):", statusError);
            await supabase.from("documents").delete().eq("id", docRecord.id);
            await supabase.storage.from("documents").remove([filePath]);
            return NextResponse.json(
                { success: false, error: "Failed to make the document available for review" },
                { status: 500 }
            );
        }

        return NextResponse.json({
            success: true,
            documentId: docRecord.id,
            data: extracted,
        });

    } catch (err) {
        console.error("There was an error with attempting to extract the data", err);
        return NextResponse.json(
            { success: false, error: "There was an error extracting data from the document" },
            { status: 500 }
        );
    }
}
