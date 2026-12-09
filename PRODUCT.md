# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

O usuário principal é o próprio responsável pelo projeto. Ele usa a lista para guardar atividades pessoais que quer viver, aprender e realizar. Nenhum outro público foi confirmado.

## Product Purpose

Guardar ideias para viver, aprender e realizar, e ajudar a escolher o próximo passo. A implementação atual organiza essas ideias como atividades, permitindo cadastrá-las, encontrá-las e acompanhar seu andamento. A interface usa “ideia” na entrada e na lista, e “atividade” nos formulários e nas ações de manutenção. Não foi definido um indicador de sucesso além desse uso.

## Positioning

Ainda não definido. O usuário não confirmou uma promessa pública de posicionamento. A implementação atual é uma lista pessoal em português, acessada por login, com uma conta compartilhada, dois perfis independentes, persistência SQLite no servidor e backup JSON manual; isso descreve o produto implementado, não um diferencial confirmado.

## Operating Context

Uso individual no navegador, com uma conta compartilhada e exatamente dois perfis. O login cria uma sessão em cookie HttpOnly; o perfil selecionado fica na sessão. Os registros ficam em um arquivo SQLite local no servidor, não no navegador. Cada perfil tem sua própria lista e pode exportar ou importar um backup JSON. Limpar os dados do navegador não remove as atividades, mas perder o arquivo SQLite sem uma cópia externa remove os dados.

## Current Workflows

Os fluxos abaixo foram verificados no código em 9 de dezembro de 2026; descrevem o produto implementado, sem estabelecer novas promessas de posicionamento.

- A entrada exige usuário e senha. Não há cadastro público nem recuperação por e-mail; as credenciais são entregues pelo administrador da conta. Depois do login, a pessoa escolhe um dos dois perfis. **Trocar perfil** retorna à seleção e **Sair** revoga a sessão.
- A página principal apresenta “Guardar uma ideia” na entrada e conduz à seção “Sua lista”. A primeira utilização oferece “Adicionar primeira ideia”; com registros existentes, a lista oferece “Adicionar ideia”.
- Cadastro e edição acontecem em um diálogo. O título é obrigatório; categoria, status e prioridade começam em “Outros”, “Quero fazer” e “B · Média”. Descrição, URL da imagem e link externo ficam em “Adicionar detalhes”, uma seção opcional que abre quando o registro editado já tem detalhes.
- A busca considera o título e combina com os filtros de categoria, status e prioridade. Os contadores por status também funcionam como filtros; clicar novamente no contador ativo remove esse filtro. Os contadores mostram os totais da coleção, enquanto a lista informa a quantidade de resultados.
- Cards mostram a prioridade como “A · Alta”, “B · Média” ou “C · Baixa”, com diferenças de texto, medidor e traço que não dependem apenas de cor. As ações permitem mudar o status, abrir o link externo, editar e solicitar exclusão. A exclusão exige confirmação; não há ação de desfazer.
- Atividades concluídas ficam em uma seção recolhível. O filtro de prioridade também se aplica a elas e combina com busca, categoria e status.
- Lista vazia, busca sem resultados e falha de leitura têm mensagens e ações próprias. Uma lista sem resultados permite limpar todos os filtros, inclusive na seção de concluídos.
- Exportar gera um backup JSON do perfil selecionado. Importar valida o arquivo e solicita confirmação; substitui atividades e histórico somente desse perfil, sem afetar o outro.

## Capabilities and Constraints

- Categorias atuais: Livros; Filmes e séries; Cursos; Projetos; Lugares; Anotações e observações; Financeiro; Dev&TI; Outros.
- Status atuais: Quero fazer; Em andamento; Concluído.
- Prioridades atuais: A · Alta; B · Média; C · Baixa. A prioridade é obrigatória, independente de categoria e status, e não altera automaticamente a ordenação existente. Registros antigos e novas atividades usam B por padrão.
- Cada atividade exige título e tem categoria, status e prioridade; descrição, imagem e link externo são opcionais. Título e descrição têm limites de 120 e 2.000 caracteres. Imagem e link são referências por URL HTTP ou HTTPS, sem upload de arquivo.
- Sem uma imagem própria, o card usa uma capa padrão da categoria. Uma URL informada pela pessoa substitui essa capa.
- A lista oferece busca por título, filtros por categoria, status e prioridade, e cards expansíveis.
- Exportação e importação usam backup JSON versionado. O backup atual é o v3 e inclui prioridade. A importação aceita v1, v2 e v3; registros v1/v2 sem prioridade recebem B. A importação valida os registros e pede confirmação antes de substituir a lista atual.
- Persistência atual: arquivo SQLite local no servidor, acessado por Drizzle ORM, com uma conta, dois perfis e sessão em cookie. Não há cadastro público, sincronização entre dispositivos nem recuperação automática de senha.
- Backup v3 conserva identificadores, datas e prioridade. Registros inválidos, categorias, status ou prioridades desconhecidos e identificadores duplicados são rejeitados. A exportação é sempre do perfil selecionado; a importação não afeta o outro perfil.
- O escopo atual não oferece prazos, lembretes, categorias personalizadas ou compartilhamento de listas. Essas ausências descrevem o código atual, não restrições para evolução futura.
- Projeto existente: Next.js 16 e React 19. A interface atual está em português do Brasil.

## Brand Commitments

O nome apresentado na página e nos metadados é “O que fazer?”. O README e a identificação de compatibilidade do backup ainda usam “O Que Quero Fazer”; preservar a compatibilidade dos dados ao evoluir a nomenclatura. A comunicação atual convida a guardar ideias e escolher o próximo passo. O rodapé atribui os direitos a Reuel Garcês e aponta para seus perfis no GitHub e LinkedIn.

## Evidence on Hand

- `components/activities-app.tsx`: entrada, lista, filtros, formulário, prioridade, feedback, exclusão e backup.
- `components/ui/expanding-cards.tsx`, `components/ui/search-with-category.tsx` e `components/ui/sign-in-6.tsx`: interação dos cards, marcadores de prioridade, busca com categoria e entrada.
- `lib/activities.ts`: modelo, validações, prioridades e contrato do backup v3.
- `lib/server/schema.ts`, `lib/server/store.ts` e `drizzle/0004_overjoyed_dormammu.sql`: persistência SQLite, restrição de prioridade e migração incremental.
- `app/layout.tsx` e `components/ui/footer.tsx`: nome público, idioma e atribuição.
- `README.md`: instruções de execução e descrição funcional, incluindo SQLite, migrações e backups.

Não há depoimentos, estudos de caso, pesquisas externas ou métricas de resultado confirmados; não inventar essas evidências. O público pessoal anteriormente confirmado é mantido; a reestruturação do código não comprova expansão de público.

## Product Principles

- Guardar ideias de atividades que o usuário quer viver, aprender e realizar.
- Permitir que o usuário organize e acompanhe essas atividades por categoria, status e prioridade.
- Permitir exportar e restaurar a lista por meio de um backup JSON versionado.

## Accessibility & Inclusion

A implementação inclui rótulos para controles, feedback anunciado por tecnologias assistivas, foco visível, expansão dos cards por teclado e respeito à preferência por movimento reduzido. A confirmação de exclusão devolve o foco ao acionador ou ao título da lista. Esses mecanismos são evidência do código, sem constituir certificação de conformidade ou validação com usuários. Nenhum padrão obrigatório ou necessidade específica adicional foi confirmado.
