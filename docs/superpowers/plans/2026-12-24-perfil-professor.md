# Perfis Secretaria e Professor(a): plano de implementação

> Execução nativa, na mesma sessão. Desenho: `docs/superpowers/specs/2026-12-24-perfil-professor-design.md`.

**Objetivo:** perfil Professor(a) limitado a Início e Boletim das próprias turmas; Funcionário vira Secretaria.

**Arquitetura:** tabela `professor_turmas` (professor, série, turno) e `pode_ver_turma(serie, turno)` no banco. Início e Boletim leem por `matriculas_visiveis` e `notas_do_ano`; nota só é gravada por `salvar_nota`, que confere a turma.

## Pontos de atenção (cada um com teste)
1. Professor(a) do 2º Ano manhã não vê nem altera o 2º Ano tarde, mesmo chamando o banco direto.
2. Trocar o perfil de Professor(a) para outro remove as turmas; não sobra acesso.
3. Professor(a) não muda o próprio perfil nem as próprias turmas.
4. Computador compartilhado: sair e entrar com outra conta não mostra dados da anterior.
5. Secretaria e Direção continuam com tudo o que tinham no boletim.

## Tarefas
- [x] **1. Banco**: `supabase/migrations/20261230_perfil_professor.sql`; verificar em Postgres local, rodando duas vezes.
- [x] **2. Acesso**: `constants.ts`, `AuthContext.tsx`, `App.tsx`, `AppSidebar.tsx`; testes `perfis`, `app-sidebar`.
- [x] **3. Usuários**: `AdminUsers.tsx` com escolha de turmas, gravando por `definir_perfil(p_usuario, p_role, p_turmas)`; teste `admin-users`.
- [x] **4. Início e Boletim**: `api.ts`, `boletimApi.ts`, `Boletim.tsx`; teste `boletim-page`.
- [x] **5. Verificação**: testes, tipos, lint, build, telas no navegador, revisão do diff, `architecture.md`.
