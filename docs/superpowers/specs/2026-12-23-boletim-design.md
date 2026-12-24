# Ficha de Notas e Boletim — desenho

**Para quê:** a secretaria lança as notas no sistema a partir de 2027 e deixa de calcular e montar boletim à mão.

**Aprovado pelo usuário em 23/12/2026** (média simples confirmada).

## O que faz
- **Configuração por ano letivo:** média da escola, número de bimestres, provas de cada bimestre (nomes editáveis) e matérias por série. Série sem matérias não tem boletim de notas.
- **Boletim:** escolher ano e aluno, preencher, salvar, imprimir a qualquer momento.
- O boletim pertence à **matrícula** (aluno + ano). Sem matrícula no ano, não há boletim.

## Regras
- Nota de 0 a 10, uma casa decimal. Em branco é permitido e nunca vira zero.
- Média do bimestre = média simples das provas. Média final = média simples dos bimestres. A do bimestre não é arredondada (aparece com duas casas, cortando o resto); só a final é arredondada, para o meio ponto mais próximo (7,1 e 7,2 → 7,0; 7,3 e 7,4 → 7,5; exatamente no meio, 7,25 e 7,75, sobe). É ela que se compara com a média da escola.
- Notas da escola: AP (Avaliação Parcial), AB (Avaliação Bimestral) e NA (Notas de Atividades); a tela mostra a sigla, com o nome ao passar o mouse.
- Faltando nota: média parcial e "Em andamento"; nunca "Reprovado".
- Recuperação abre só na matéria que fechou abaixo da média; re-recuperação, só se a recuperação ficou abaixo. Em ambas passa quem tirar a média da escola ou mais **naquela prova**.
- Aprovado/Reprovado liberam com todas as notas necessárias lançadas; o sistema sugere, a secretária confirma, o boletim trava, e pode ser reaberto.
- Transferido fica sempre liberado e muda o status da matrícula; reabrir volta para Ativo.
- PDF com o timbre da escola, campos vazios onde não há nota.

## Abordagens
1. **Notas em linhas próprias, ligadas à matrícula; cálculo no app (escolhida):** uma linha por nota, resultado sempre recalculado, sem valor velho gravado. Só a decisão da secretária é gravada.
2. Um JSON de notas por boletim: menos tabelas, mas dois usuários sobrescrevem um ao outro e fica difícil fazer relatórios.
3. Cálculo no banco: útil com vários clientes; aqui duplicaria a regra.

## Decisões do construtor
- A comparação com a média usa o valor arredondado a uma casa, o mesmo que aparece na tela.
- Matéria ou prova com nota lançada não pode ser excluída (o banco recusa).

## Fora de escopo
Faltas, lançamento por turma, conceitos do Infantil, pesos.
