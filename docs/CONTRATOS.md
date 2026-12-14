# Contratos de clientes

**Onde:** Empresa › Clientes › abrir o cliente › **Gerar contrato** (no topo da ficha).

O formulário também abre sozinho quando um lead vira cliente no CRM ("Fechou contrato") e quando você cadastra um cliente novo.

1. Escolha **Pessoa física** ou **Empresa (CNPJ)**.
2. Preencha os dados do cliente e os da proposta aprovada. O valor, o 1º vencimento, o prazo e a quantidade de conteúdos já vêm do cadastro do cliente.
3. Monte o **Anexo I** com as entregas do mês. Use "+ Entrega" para acrescentar linhas.
4. Clique em **Baixar PDF** (para assinar) ou em **Word** (para editar).

O sistema confere o CPF e o CNPJ (dígitos verificadores), o e-mail e os campos obrigatórios antes de gerar.

## Como os dados ficam protegidos

- Os dados ficam na coleção `contratos` do banco privado (Supabase com RLS: só o dono logado acessa).
- O PDF e o Word são montados **no próprio navegador**. Nada é enviado para IA ou para outro serviço. O gerador de PDF (pdfmake) é só código, carregado com verificação de integridade (SRI).
- O **Jarvis não lê nem altera** a coleção `contratos`. Nas leituras de clientes, o CPF/CNPJ (`documento`) também fica oculto para ele. Veja `COLECOES_PRIVADAS` e `CAMPOS_PRIVADOS` em `jarvis/jarvis/dashplasso.py`.

## O que muda conforme o tipo de cliente

| | Pessoa física | Empresa |
|---|---|---|
| Arrependimento em 7 dias (CDC, art. 49), quando o contrato é assinado à distância | sim (item 11.5) | não |
| Limite de responsabilidade de 3 mensalidades | não (o CDC não permite) | sim (item 8.3) |
| Representante legal | não | sim |

## Mudar o texto do contrato

O texto fica **só** em `assets/contrato.js`, na função `montar()`, e vale para o PDF e para o Word ao mesmo tempo. Ao mudar uma cláusula, atualize a constante `VERSAO`: cada contrato salvo guarda a versão do modelo usada (`versaoModelo`) e a data em que foi gerado (`geradoEm`).
