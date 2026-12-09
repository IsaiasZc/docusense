-- Apply after docusense_schema.sql. Save the review and approval together.
create or replace function public.approve_document_review(
  review_document_id uuid,
  review_fields jsonb,
  review_items jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  updated_items integer;
begin
  perform 1 from public.documents
  where id = review_document_id and status in ('pending_review', 'approved')
  for update;

  if not found then
    raise exception 'Document is not available for review';
  end if;

  insert into public.document_fields (document_id, field_name, value)
  select review_document_id, field.field_name, field.value
  from jsonb_to_recordset(review_fields) as field(field_name text, value text)
  on conflict (document_id, field_name) do update set value = excluded.value;

  update public.line_items as item
  set description = draft.description,
      quantity = draft.quantity,
      unit_price = draft.unit_price,
      total = draft.total
  from jsonb_to_recordset(review_items)
    as draft(id uuid, description text, quantity numeric, unit_price numeric, total numeric)
  where item.document_id = review_document_id and item.id = draft.id;

  get diagnostics updated_items = row_count;
  if updated_items <> jsonb_array_length(review_items) then
    raise exception 'Could not update all line items';
  end if;

  update public.documents
  set status = 'approved', approved_at = now()
  where id = review_document_id;
end;
$$;
