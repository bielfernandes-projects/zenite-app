# Mensalidades: plano de implementação

> Execução nativa, na mesma sessão. Desenho: `docs/superpowers/specs/2026-12-24-mensalidades-design.md`.

**Objetivo:** acompanhar as 13 mensalidades de cada aluno, com pagamentos registrados à mão, situação e relatórios.

**Arquitetura:** condições do ano na matrícula; ajustes e pagamentos em linhas; cálculo puro em `src/lib/mensalidades.ts`, usado pelas telas e pelos PDFs. Gravações por funções do banco, que conferem os limites com trava na matrícula.

## Regras globais
Contas em centavos; datas no horário de Fortaleza no banco; matrícula zerada nunca é inadimplência; anos a partir de 2026; textos em português.

## Pontos de atenção (cada um com teste)
1. Aluno importado em dezembro/2026 não pode parecer que entrou só em dezembro: vale a data mais antiga entre matrícula e cadastro; sem data no cadastro e matrícula criada junto com ele, começa em janeiro.
2. Status mudado no cadastro do aluno, e não na matrícula, também registra a saída.
3. Pagamento de mês fora do período (adiantado por quem saiu) não some dos totais.
4. Mudança do valor do ano não reabre parcela já paga.
5. Dois lançamentos simultâneos da mesma parcela não passam do valor dela.

## Tarefas
- [x] **1. Banco**: `supabase/migrations/20261225_mensalidades.sql`; verificar em Postgres local, rodando duas vezes.
- [x] **2. Cálculo**: `src/lib/mensalidades.ts` + `src/test/mensalidades.test.ts`: `calcularMensalidades`, `resumir`, `previaDiluicao`, `lerValor`.
- [x] **3. API**: `src/lib/mensalidadesApi.ts`.
- [x] **4. Telas**: `src/pages/Mensalidades.tsx`, `src/components/mensalidades/ParcelaDialog.tsx`, `FinanceiroDoAluno.tsx`, aba no perfil, rota, menu, caminho no topo; mensagem ao tentar excluir quem tem pagamento; teste da tela.
- [x] **5. PDFs**: `src/lib/mensalidadesPdf.ts`, geral e individual, conferidos visualmente.
- [x] **6. Verificação**: testes, tipos, lint, build, telas no navegador, revisão do diff, documentação.
