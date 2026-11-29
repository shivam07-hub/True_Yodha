-- The ₹999 AI Workflow Audit retired into the ₹599 pack on 2026-11-27 (ENG5,
-- ARCHIVE). Its two tables held 0 rows at the drop (0 orders ever) and no code
-- reads them. Dropped with Shivam's yes, 2026-11-30; applied to production the
-- same day. The create script is 20260905h_ai_workflow_audit.sql if the product
-- ever returns.
--
-- Drafts first: they reference audits. No view, function or policy outside
-- these two tables depends on them (checked 2026-11-30), so no CASCADE.

do $$
begin
  if (select count(*) from public.ai_workflow_audits) > 0
     or (select count(*) from public.ai_workflow_audit_drafts) > 0 then
    raise exception 'ai_workflow_audit tables are not empty; refusing to drop';
  end if;
end $$;

drop table if exists public.ai_workflow_audit_drafts;
drop table if exists public.ai_workflow_audits;

notify pgrst, 'reload schema';
