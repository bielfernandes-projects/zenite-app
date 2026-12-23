-- Modelos de documentos: papel timbrado opcional e rodapé próprio
alter table public.templates_documentos
  add column if not exists cabecalho boolean not null default true,
  add column if not exists rodape text not null default '';
notify pgrst, 'reload schema';
