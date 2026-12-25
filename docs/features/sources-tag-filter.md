# Feature: Filtrar fontes por tag (#/fontes)

- **Status**: In Progress (aguardando verificação de build/visual)
- **Date**: 2026-12-24
- **Author/Agent**: Hermes (AI Assistant)
- **Target Components**: UI — `caqdas-sources-view`
- **Document Path**: `docs/features/sources-tag-filter.md`

## 1. Goal & Overview
### 1.1 Objective
Permitir que o pesquisador filtre as fontes listadas em `#/fontes` (aba "Gerenciador de Arquivos") pelas tags associadas aos documentos.

### 1.2 Motivation & Value
O corpus cresce rapidamente; as tags já são o mecanismo de organização (inclusive de inclusão em projetos), mas a lista de fontes só permitia busca textual no painel de tags, e o `fzl-file-manager` não tinha filtro algum.

### 1.3 Scope & Acceptance Criteria
- [x] Barra de chips com todas as tags presentes no escopo atual (Projeto ativo / Todos os textos), com contagem de fontes.
- [x] Seleção múltipla de tags; modo "Qualquer tag" (OR, padrão) ou "Todas as tags" (AND).
- [x] O filtro se aplica ao `fzl-file-manager` e à lista "Tags dos Textos & Inclusão no Projeto".
- [x] Comparação de tags é case-insensitive e sem acentos (reusa `tagKey`).
- [x] Contador "N de M fonte(s)" e botão "Limpar filtro".
- [x] Tags selecionadas que não existem no escopo atual continuam visíveis (contagem 0) para poderem ser desmarcadas.

## 2. Task Breakdown & Justifications

### Task 1: Estado e lógica de filtro
- **Status**: [x] Completed
- **Justification**: Uma única fonte de verdade (`selectedTagFilters`, `tagFilterMode`) garante que gerenciador de arquivos e painel de tags mostrem o mesmo recorte.
- **Affected Files/Components**: `src/views/caqdas-sources-view.js`
- **What Was Done**:
  - Novas propriedades reativas `selectedTagFilters` (chaves canônicas) e `tagFilterMode` (`'any' | 'all'`).
  - Métodos `_getScopeTagOptions`, `_docMatchesTagFilter`, `_getTagFilteredDocuments`, `_setTagFilters`, `_toggleTagFilter`.
  - `_setTagFilters` chama `_refreshFileManager()` após o update, pois o `fzl-file-manager` só relê dados via `fetchHandler`.
  - Usa apenas `doc.tags` reais (não o fallback participante/grupo que `_getManagedFiles` exibe).

### Task 2: Aplicar filtro às listas
- **Status**: [x] Completed
- **Justification**: Sem isso a seleção de tags não teria efeito sobre o que o usuário vê.
- **Affected Files/Components**: `src/views/caqdas-sources-view.js`
- **What Was Done**:
  - `_getManagedFiles()` agora mapeia `_getTagFilteredDocuments()`.
  - `_renderDocumentTagsManager()` aplica `_docMatchesTagFilter` antes da busca textual existente.

### Task 3: UI da barra de filtro
- **Status**: [x] Completed
- **Justification**: O usuário precisa descobrir as tags disponíveis e ver o efeito do filtro.
- **Affected Files/Components**: `src/views/caqdas-sources-view.js`
- **What Was Done**:
  - `_renderTagFilterBar()` renderizado logo abaixo da barra de escopo; oculto quando não há tags.
  - Estilos `.tag-filter-bar`, `.tag-filter-head`, `.tag-filter-chips`, `.tag-filter-chip(.active)`; chips com `aria-pressed`.

## 3. Verification & Validation
- `node --check src/views/caqdas-sources-view.js` → OK.
- `node --test tests/project-corpus-utils.test.mjs` → 8/8 pass; `tagKey` normaliza `Educação`/`educacao `/` EDUCAÇÃO` → `educacao`.
- `npm run build` → NÃO executado com sucesso: o submódulo `fzl-fund-ui` não está inicializado e as dependências (vite, lit) não estão instaladas neste checkout. Pendente: `git submodule update --init && npm install && npm run build` e verificação visual em `#/fontes`.

## 4. Summary & Lessons Learned
- Filtro por tag implementado em `#/fontes`, compartilhado entre gerenciador de arquivos e painel de tags. Falta verificação de build/visual.
