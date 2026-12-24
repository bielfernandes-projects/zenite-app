# Perfis Secretaria e Professor(a) (desenho)

**Aprovado pelo usuário em 24/12/2026**, com vínculo por série e turno.

**Para quê:** cada professor(a) lança as próprias notas sem ver o resto da escola.

## O que o usuário definiu
- "Funcionário" passa a se chamar "Secretaria"; o acesso não muda.
- Novo perfil Professor(a), que só usa Início e Boletim.
- A conta nova espera a Direção, que define o perfil. Para Professor(a), escolhe também as turmas (**série e turno**).
- O professor(a) só vê os alunos e lança notas das turmas dele(a).

## Propostas do construtor, aprovadas junto
- Pelo menos uma turma é obrigatória; "Editar turmas" muda depois.
- Início: o mesmo painel, contando só as turmas do professor(a).
- Boletim: todas as matérias e também os anos anteriores dessas turmas. Lança notas e imprime.
- Não configura matérias, provas e média; não registra Aprovado, Reprovado ou Transferido; não reabre boletim.
- Endereço direto de outra página mostra "Acesso negado". "Meu Perfil" continua liberado.
- O limite vale no banco: o professor(a) não lê cadastro, CPF, endereço nem valor de mensalidade.

## Caminhos considerados
1. **Funções do banco que devolvem só as colunas necessárias (escolhido).** As mesmas telas servem a todos os perfis, e o banco filtra.
2. Regras por linha direto em `matriculas` e `alunos`: mais simples, mas entregaria a linha inteira, com CPF e mensalidade.
3. Só esconder no menu: não protege nada.

No banco, a Secretaria continua gravada como `funcionario`, como a Direção já é `admin`.
