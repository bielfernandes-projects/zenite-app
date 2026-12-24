# Mensalidades: acompanhamento financeiro por aluno (desenho)

**Aprovado pelo usuário em 24/12/2026**, com 2026 incluído.

**Para quê:** saber, por aluno e no geral, o que foi pago, o que falta e quem está inadimplente, e tirar relatórios disso. O sistema registra pagamentos recebidos por fora; não cobra nem recebe.

## O que o usuário definiu
- Meses pagos, quanto falta e quanto foi recebido, por aluno.
- Total de alunos adimplentes e inadimplentes.
- Relatório geral e relatório de cada aluno.
- Sem recebimento de pagamento pelo sistema.
- São **13 mensalidades por ano; a 1ª é a matrícula**.
- **Matrícula zerada não é inadimplência:** ela pode ter sido isentada ou diluída nos outros meses.

As demais regras abaixo são propostas do construtor.

## Regras
**Parcelas**
- 13 por matrícula (aluno + ano): Matrícula, depois janeiro a dezembro. Todas com o mesmo valor, salvo ajuste.
- A Matrícula vence na data da matrícula. As demais vencem no dia de vencimento do aluno; sem dia cadastrado, dia 10 (o padrão que a ficha já mostra). Se o mês não tem esse dia, vence no último dia do mês.
- Quem entra durante o ano deve a Matrícula e os meses a partir do mês de entrada. Matrícula feita antes do ano letivo começa em janeiro. Vale a data mais antiga entre a matrícula e o cadastro do aluno. Corrigir a data no histórico de matrícula recalcula o primeiro mês só por ela. O primeiro mês pode ser corrigido (veterano cadastrado com atraso).
- Quem sai (Transferido ou Desistente) não deve as mensalidades que vencem do dia da saída em diante. Sem data de saída informada, as parcelas continuam contando e a tela avisa que falta a data. O cadastro e o histórico de matrícula perguntam a data ao marcar a saída; por outros caminhos vale a data do dia, que pode ser corrigida. Voltar para Ativo limpa a data.

**Valores**
- Valor e dia de vencimento são copiados do cadastro para a matrícula quando ela é criada. Mudar o cadastro depois não altera anos que já têm valor; a mudança do ano é feita em Mensalidades.
- Matrícula sem valor recebe o valor assim que ele for preenchido no cadastro. Até lá, o aluno fica em "Sem valor definido", fora dos totais e das duas contagens.
- Qualquer parcela pode ter o valor ajustado ou ser isenta (valor zero), com motivo opcional.
- **Matrícula zerada nunca conta como inadimplência** (definido pelo usuário). Ela pode ser zerada de dois jeitos:
  - **Isentar:** a Matrícula vira zero e os outros meses não mudam. Aparece como "Isenta".
  - **Diluir nos outros meses:** a Matrícula vira zero e o valor dela é dividido igualmente entre os meses devidos ainda sem pagamento e não isentos, somado ao valor de cada um; a sobra de centavos vai no último. O total do ano não muda. Aparece como "Diluída". A tela mostra o novo valor dos meses antes de confirmar.
  - Matrícula com pagamento lançado não pode ser isentada nem diluída sem antes excluir o pagamento. Diluir é gravado de uma vez só, tudo ou nada, e pode ser desfeito enquanto nenhum dos meses que receberam a diferença tiver pagamento.

**Pagamentos**
- Cada pagamento tem parcela, valor maior que zero, data (não futura), forma (Pix, dinheiro, cartão, transferência, boleto, outro) e observação opcional.
- Uma parcela aceita vários pagamentos. O total não pode passar do valor da parcela.
- O valor de uma parcela não pode ser reduzido abaixo do que já foi pago nela.
- Pagamentos podem ser corrigidos ou excluídos, com confirmação na exclusão. Tudo entra na auditoria já existente.
- Matrícula com pagamento lançado não pode ser excluída, nem o aluno dela.

**Situação**
- Parcela: Isenta, Diluída (só a Matrícula), Paga, Parcial, Em atraso ou A vencer. Vence hoje ainda não é atraso. Parcial vencida é Em atraso.
- Aluno inadimplente: ao menos uma parcela vencida com saldo. Os demais com valor definido são adimplentes.
- Quem saiu devendo continua contando como inadimplente.
- Recebido + Em atraso + A vencer = Total previsto.
- Sem multa nem juros.

**Início:** ano letivo de 2026 (escolha do usuário). Até os pagamentos de 2026 serem lançados, as parcelas vencidas aparecem em atraso.

## Telas
1. **Financeiro > Mensalidades** (`/financeiro/mensalidades`): filtros de ano, série, turno, situação e busca por nome; cartões Recebido, Em atraso, A vencer, Adimplentes, Inadimplentes; aviso de alunos sem valor; grade aluno x 13 parcelas, com cor, texto e valor em atraso. Os cartões seguem os filtros.
2. **Clique na parcela:** saldo, pagamentos lançados, novo pagamento (já preenchido com o saldo e a data de hoje), ajuste ou isenção; na Matrícula, também diluir.
3. **Ficha do aluno > aba Financeiro:** ano, resumo, 13 parcelas, histórico, valor, vencimento, primeiro mês e data de saída do ano.

## Relatórios em PDF, com o timbre da escola
- **Geral:** respeita os filtros e os informa no papel; totais, contagens, tabela por aluno (série, previsto, recebido, em atraso, a vencer, parcelas em atraso) e data de emissão.
- **Individual:** aluno, responsável financeiro, 13 parcelas (vencimento, valor, pago, saldo, situação), pagamentos e totais.

## Abordagens
1. **Guardar as condições na matrícula e só os pagamentos e ajustes em linhas; calcular a situação no app (escolhida).** Nada para gerar todo ano e nenhum status velho gravado. É o mesmo caminho do Boletim.
2. Gravar as 13 parcelas de cada aluno: consulta mais simples, mas exige gerar, regerar e corrigir linhas a cada mudança de matrícula.
3. Marcar só pago/não pago por mês: mais rápido, mas perde pagamento parcial, data, forma e valor recebido.

## Banco
- `matriculas`: `valor_mensalidade`, `dia_vencimento`, `mes_inicio`, `data_saida`; preenchidos por gatilho, pois a matrícula é criada em vários pontos do app.
- `mensalidade_ajustes`: matrícula, parcela (0 = Matrícula, 1 a 12 = mês), valor, tipo (ajuste, isenção ou diluição), motivo; uma linha por parcela.
- `mensalidade_pagamentos`: matrícula, parcela, valor, data, forma, observação.
- Limites de valor conferidos no banco, com trava na matrícula, para dois usuários não lançarem o mesmo pagamento.
- Acesso só da equipe (`is_staff`) e auditoria, como nas demais tabelas.
- Matrículas de 2026 em diante já existentes recebem o valor atual do cadastro na migração.

## Verificação
Testes das regras (13 parcelas, entrada e saída no meio do ano, dia 31, parcial, isenção, diluição com sobra de centavos, sem valor, soma dos totais), da tela e dos PDFs.

## Fora de escopo
Cobrança, boleto, Pix automático, multa, juros, aviso ao responsável, vendas de produtos, despesas da escola.
