import { LitElement, html, css, nothing } from 'lit'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'

const TUTORIALS = [
  {
    id: 'public-doc',
    badge: 'Tutorial 1',
    title: 'Como compartilhar publicamente um documento e sua codificação (grifos) sem login',
    summary:
      'Compartilhe um único documento com todos os seus grifos coloridos, códigos e categorias referenciados para que qualquer pessoa visualize diretamente no FZL CAQDAS sem precisar criar conta ou fazer login.',
    ctaHref: '#/codificacao',
    ctaLabel: 'Ir para Área de Codificação →',
    steps: [
      {
        num: '1.1',
        heading: 'Abra o documento codificado e clique em "Compartilhar Documento & Grifos"',
        body: 'Na tela Área de Codificação (#/codificacao) — ou em Fontes & Documentos (#/fontes) — selecione o documento que já possui trechos grifados e clique no botão "Compartilhar Documento & Grifos" na barra superior.',
        img: './docs/tutorials/01-coding-share-btn.png',
        alt: 'Tela Área de Codificação mostrando entrevista com grifos coloridos e botão Compartilhar Documento e Grifos',
        caption: 'Figura 1.1 — Área de Codificação com grifos coloridos e o botão "Compartilhar Documento & Grifos" no topo.'
      },
      {
        num: '1.2',
        heading: 'Revise a ética (CEP/LGPD), escolha a visibilidade e gere o link público',
        body: 'No modal de compartilhamento, mantenha marcada a proteção "Ocultar notas/memos privados dos grifos" (recomendado para CEP/LGPD), selecione "Link somente leitura (sem login)" ou "Totalmente público (sem login)", confirme a revisão ética e clique em "Gerar link para visualizar no app". Depois, clique em "Copiar link" (ou baixe o pacote .caqdas-share.json).',
        img: './docs/tutorials/02-share-document-dialog.png',
        alt: 'Modal Compartilhar Documento e Grifos com opção CEP/LGPD, seletor de visibilidade e link público gerado',
        caption: 'Figura 1.2 — Modal de compartilhamento com filtro CEP/LGPD, visibilidade sem login e link público pronto para copiar.'
      },
      {
        num: '1.3',
        heading: 'Qualquer pessoa visualiza o documento e os grifos no app sem login',
        body: 'Ao abrir o link (#/compartilhado/doc?...), o visitante acessa imediatamente o texto (ou PDF), todos os grifos coloridos, filtros por código e categorias em modo isolado somente leitura — sem exigir login e sem sobrescrever seu próprio espaço. Se desejar, o visitante pode clicar em "Importar cópia para meu corpus".',
        img: './docs/tutorials/03-public-shared-doc-view.png',
        alt: 'Visualizador público de documento compartilhado exibindo banner de leitura isolada, grifos coloridos e painel lateral de códigos',
        caption: 'Figura 1.3 — Visualização pública sem login em #/compartilhado/doc com grifos interativos, filtros por código e botão de importação.'
      }
    ]
  },
  {
    id: 'readonly-project',
    badge: 'Tutorial 2',
    title: 'Como convidar outro pesquisador para um projeto em modo Somente leitura',
    summary:
      'Permita que avaliadores, membros de banca ou colegas explorem todo o projeto (corpus, grifos, hipóteses, livro de códigos e grafo) dentro do app, com proteção total contra alterações acidentais.',
    ctaHref: '#/compartilhamento',
    ctaLabel: 'Abrir Equipe, Papéis & Compartilhamento →',
    steps: [
      {
        num: '2.1',
        heading: 'Gere um link direto de convite com papel "Somente leitura"',
        body: 'Acesse Equipe, Papéis & Compartilhamento (#/compartilhamento) no menu lateral. No cartão "Gerar Link Direto de Convite por Papel", selecione "Somente leitura" no seletor de papel, clique em "Gerar link de convite" e copie o link (#/convite?...&role=viewer) para enviar ao pesquisador convidado.',
        img: './docs/tutorials/04-invite-readonly-generate.png',
        alt: 'Tela Equipe, Papéis e Compartilhamento com seletor Somente leitura e link de convite gerado',
        caption: 'Figura 2.1 — Geração de link de convite específico para o papel "Somente leitura" (role=viewer).'
      },
      {
        num: '2.2',
        heading: 'O pesquisador convidado aceita o convite em modo somente leitura',
        body: 'Ao abrir o link recebido, o convidado vê a tela "Convite para Projeto de Pesquisa" (#/convite) já preenchida com o repositório, a branch e o selo "Papel atribuído: Somente leitura". Após informar o token de acesso e clicar em "Aceitar Convite & Sincronizar Projeto", o app carrega o projeto inteiro bloqueando mutações em grifos, hipóteses, códigos, memos e exclusão de corpus.',
        img: './docs/tutorials/05-invite-readonly-accept.png',
        alt: 'Tela de aceite de convite mostrando papel atribuído Somente leitura e campos preenchidos do projeto',
        caption: 'Figura 2.2 — Tela de aceite (#/convite) configurada automaticamente para visualização somente leitura.'
      }
    ]
  },
  {
    id: 'setup-roles',
    badge: 'Tutorial 3',
    title: 'Como configurar papéis de diferentes usuários no mesmo projeto',
    summary:
      'Administre sua equipe de pesquisa atribuindo papéis distintos — Prof(a). Orientador(a), Co-pesquisador(a) e Somente leitura — com sincronização JSON bidirecional sem isolamento para papéis de edição.',
    ctaHref: '#/compartilhamento',
    ctaLabel: 'Gerenciar Membros e Papéis →',
    steps: [
      {
        num: '3.1',
        heading: 'Adicione membros, defina ou altere papéis e compartilhe a pasta do Drive',
        body: 'Em Equipe, Papéis & Compartilhamento (#/compartilhamento), role até "Membros e Papéis". Preencha Nome, E-mail e Usuário GitHub (opcional), escolha o papel adequado — Prof(a). Orientador(a), Co-pesquisador(a) ou Somente leitura — e clique em "Convidar". Você pode trocar o papel de qualquer membro a qualquer momento no seletor da linha ou revogar o acesso em "Revogar". Logo abaixo, use o "Assistente Google Drive" para liberar a pasta /APP-CAQDAS-HOME-DIR para o e-mail do(a) orientador(a).',
        img: './docs/tutorials/06-project-members-roles.png',
        alt: 'Gerenciador de Membros e Papéis mostrando Prof(a). Orientador(a), Co-pesquisador(a) e Somente leitura com seletores de papel e Assistente Google Drive',
        caption: 'Figura 3.1 — Administração de diferentes usuários e papéis no mesmo projeto + assistente de compartilhamento da pasta no Google Drive.'
      }
    ]
  }
]

export class CaqdasAppDocsView extends LitElement {
  static properties = {
    activeTutorialFilter: { state: true },
    lightboxImage: { state: true }
  }

  static styles = css`
    :host {
      display: block;
      padding: 24px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .header-box {
      background: var(--md-sys-color-surface-container, #f3f5f5);
      border: 1px solid var(--md-sys-color-outline-variant, #d8e0df);
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 20px;
    }

    h1 {
      margin: 0 0 8px 0;
      color: var(--md-sys-color-primary, #006a6a);
      font-size: 1.65rem;
    }

    .notice-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      background: #ede7f6;
      color: #311b92;
      padding: 10px 16px;
      border-radius: 10px;
      font-size: 0.9rem;
      margin-top: 12px;
    }

    .card {
      background: var(--md-sys-color-surface, #fff);
      border: 1px solid var(--md-sys-color-outline-variant, #e0e0e0);
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 18px;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 16px;
    }

    .step-card {
      border: 1px solid #e6e6e6;
      border-radius: 10px;
      padding: 16px;
      background: #fafafa;
    }

    .step-num {
      display: inline-block;
      min-width: 26px;
      height: 26px;
      line-height: 26px;
      padding: 0 6px;
      text-align: center;
      border-radius: 999px;
      background: var(--md-sys-color-primary, #006a6a);
      color: white;
      font-weight: 700;
      font-size: 0.82rem;
      margin-right: 8px;
    }

    .tutorial-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 12px 0 20px 0;
    }

    .tab-pill {
      font: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      padding: 8px 14px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      cursor: pointer;
    }

    .tab-pill.active {
      background: var(--md-sys-color-primary, #006a6a);
      border-color: var(--md-sys-color-primary, #006a6a);
      color: #ffffff;
    }

    .tutorial-block {
      border: 1px solid #dbe3e2;
      border-radius: 14px;
      padding: 20px;
      background: #fbfdfd;
      margin-bottom: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .tutorial-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .tutorial-badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      background: #ccfbf1;
      color: #0f766e;
      font-size: 0.78rem;
      font-weight: 700;
      margin-bottom: 6px;
    }

    .tutorial-head h3 {
      margin: 0 0 6px 0;
      font-size: 1.2rem;
      color: #0f172a;
    }

    .tutorial-head p {
      margin: 0;
      font-size: 0.92rem;
      color: #475569;
      line-height: 1.5;
    }

    .tutorial-step {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .tutorial-step-title {
      font-size: 1rem;
      font-weight: 700;
      color: #0f172a;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
    }

    .tutorial-step-body {
      margin: 0;
      font-size: 0.92rem;
      color: #334155;
      line-height: 1.55;
    }

    figure.screenshot-frame {
      margin: 4px 0 0 0;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      overflow: hidden;
      cursor: zoom-in;
      transition: box-shadow 0.15s ease;
    }

    figure.screenshot-frame:hover {
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.12);
    }

    figure.screenshot-frame img {
      display: block;
      width: 100%;
      height: auto;
      border-bottom: 1px solid #e2e8f0;
    }

    figure.screenshot-frame figcaption {
      padding: 9px 14px;
      font-size: 0.82rem;
      color: #475569;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .zoom-hint {
      font-size: 0.76rem;
      color: #0f766e;
      font-weight: 600;
    }

    .lightbox {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.82);
      z-index: 1500;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px;
      gap: 12px;
    }

    .lightbox img {
      max-width: min(1280px, 96vw);
      max-height: 84vh;
      border-radius: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      background: #ffffff;
    }

    .lightbox-bar {
      display: flex;
      align-items: center;
      gap: 14px;
      color: #f8fafc;
      font-size: 0.9rem;
    }

    .lightbox-close {
      border: 1px solid #94a3b8;
      background: #1e293b;
      color: #ffffff;
      border-radius: 8px;
      padding: 6px 14px;
      font-weight: 600;
      cursor: pointer;
    }

    code {
      background: #f0f3f3;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 0.86rem;
    }

    a.ext-link {
      color: var(--md-sys-color-primary, #006a6a);
      font-weight: 600;
      text-decoration: none;
    }

    a.ext-link:hover {
      text-decoration: underline;
    }
  `

  constructor() {
    super()
    this.activeTutorialFilter = 'all'
    this.lightboxImage = null
  }

  render() {
    const visibleTutorials =
      this.activeTutorialFilter === 'all'
        ? TUTORIALS
        : TUTORIALS.filter((t) => t.id === this.activeTutorialFilter)

    return html`
      <div class="header-box">
        <h1>Documentação de Utilização do Aplicativo (Manual de Uso)</h1>
        <p style="margin: 0; color: var(--md-sys-color-on-surface-variant, #49454f);">
          Guia operacional das telas, tutoriais ilustrados passo a passo, exportação de dados e compartilhamento colaborativo no <strong>FZL CAQDAS</strong>.
        </p>

        <div class="notice-banner">
          <span>
            🛠️ <strong>Manual Técnico do Software:</strong> Este guia trata do uso prático da ferramenta com capturas reais das telas. Os textos da metodologia de Bardin ficam separados no referencial teórico.
          </span>
          <a class="ext-link" href="#/teoria-bardin">Ir para Teoria: Análise de Bardin →</a>
        </div>
      </div>

      <div class="card">
        <h2 style="margin-top: 0; color: var(--md-sys-color-primary, #006a6a);">
          Tutoriais Ilustrados Passo a Passo (Compartilhamento &amp; Papéis)
        </h2>
        <p style="margin: 0; font-size: 0.92rem; color: #475569;">
          Clique em qualquer captura de tela para ampliar em tamanho real.
        </p>

        <div class="tutorial-tabs">
          <button
            type="button"
            class="tab-pill ${this.activeTutorialFilter === 'all' ? 'active' : ''}"
            @click=${() => {
              this.activeTutorialFilter = 'all'
            }}
          >
            Todos os Tutoriais (3)
          </button>
          <button
            type="button"
            class="tab-pill ${this.activeTutorialFilter === 'public-doc' ? 'active' : ''}"
            @click=${() => {
              this.activeTutorialFilter = 'public-doc'
            }}
          >
            1. Compartilhar Documento &amp; Grifos (Público)
          </button>
          <button
            type="button"
            class="tab-pill ${this.activeTutorialFilter === 'readonly-project' ? 'active' : ''}"
            @click=${() => {
              this.activeTutorialFilter = 'readonly-project'
            }}
          >
            2. Convidar Pesquisador (Somente Leitura)
          </button>
          <button
            type="button"
            class="tab-pill ${this.activeTutorialFilter === 'setup-roles' ? 'active' : ''}"
            @click=${() => {
              this.activeTutorialFilter = 'setup-roles'
            }}
          >
            3. Configurar Papéis de Diferentes Usuários
          </button>
        </div>

        ${visibleTutorials.map(
          (tut) => html`
            <section class="tutorial-block">
              <div class="tutorial-head">
                <div style="flex: 1; min-width: 260px;">
                  <span class="tutorial-badge">${tut.badge}</span>
                  <h3>${tut.title}</h3>
                  <p>${tut.summary}</p>
                </div>
                <a class="ext-link" href=${tut.ctaHref}>${tut.ctaLabel}</a>
              </div>

              ${tut.steps.map(
                (step) => html`
                  <div class="tutorial-step">
                    <div class="tutorial-step-title">
                      <span class="step-num">${step.num}</span>
                      <span>${step.heading}</span>
                    </div>
                    <p class="tutorial-step-body">${step.body}</p>
                    <figure
                      class="screenshot-frame"
                      @click=${() => {
                        this.lightboxImage = { src: step.img, caption: step.caption, alt: step.alt }
                      }}
                    >
                      <img src=${step.img} alt=${step.alt} loading="lazy" />
                      <figcaption>
                        <span>${step.caption}</span>
                        <span class="zoom-hint">🔍 Clique para ampliar</span>
                      </figcaption>
                    </figure>
                  </div>
                `
              )}
            </section>
          `
        )}
      </div>

      <div class="card">
        <h2 style="margin-top: 0; color: var(--md-sys-color-primary, #006a6a);">
          Fluxo Operacional no Aplicativo
        </h2>

        <div class="grid-2">
          <div class="step-card">
            <div style="margin-bottom: 8px;">
              <span class="step-num">1</span>
              <strong>Cadastrar ou Importar Fontes</strong>
            </div>
            <p style="margin: 0; font-size: 0.92rem; color: #444; line-height: 1.5;">
              Em <a class="ext-link" href="#/fontes">Fontes &amp; Documentos</a>, visualize entrevistas carregadas ou clique em <em>Adicionar Documento</em> para inserir novas transcrições identificando o participante.
            </p>
          </div>

          <div class="step-card">
            <div style="margin-bottom: 8px;">
              <span class="step-num">2</span>
              <strong>Estruturar o Livro de Códigos</strong>
            </div>
            <p style="margin: 0; font-size: 0.92rem; color: #444; line-height: 1.5;">
              Em <a class="ext-link" href="#/codebook">Livro de Códigos</a>, organize suas categorias, atribua cores e defina o critério operacional de cada código antes ou durante a análise.
            </p>
          </div>

          <div class="step-card">
            <div style="margin-bottom: 8px;">
              <span class="step-num">3</span>
              <strong>Codificar Trechos no Texto</strong>
            </div>
            <p style="margin: 0; font-size: 0.92rem; color: #444; line-height: 1.5;">
              Em <a class="ext-link" href="#/codificacao">Área de Codificação</a>, escolha o documento, selecione um trecho com o mouse, escolha o código desejado e clique em <em>Codificar Trecho</em>.
            </p>
          </div>

          <div class="step-card">
            <div style="margin-bottom: 8px;">
              <span class="step-num">4</span>
              <strong>Comparar Casos, Registrar Memos e Exportar</strong>
            </div>
            <p style="margin: 0; font-size: 0.92rem; color: #444; line-height: 1.5;">
              Use a <a class="ext-link" href="#/comparativo">Matriz Comparativa</a> para cruzar participantes e códigos, registre reflexões e pareceres de orientação em <a class="ext-link" href="#/memos">Memos</a> e baixe o projeto em JSON na tela de <a class="ext-link" href="#/relatorios">Relatórios &amp; Python</a>.
            </p>
          </div>
        </div>
      </div>

      <div class="card">
        <h2 style="margin-top: 0; color: var(--md-sys-color-primary, #006a6a);">
          Separação de Armazenamento, Ética (CEP/LGPD) &amp; Backup
        </h2>
        <ul style="line-height: 1.7; padding-left: 20px; margin: 0; color: #333;">
          <li>
            <strong>Dados Empíricos &amp; Política de Compartilhamento</strong> (documentos, códigos, categorias, citações, hipóteses, memos e papéis): salvos no escopo da conta no navegador e sincronizados em JSON no repositório privado GitHub do projeto.
          </li>
          <li>
            <strong>Pareceres de Orientação (Pendente / Atendido):</strong> em <a class="ext-link" href="#/memos">Memos &amp; Diário de Bordo</a>, o(a) <strong>Prof(a). Orientador(a)</strong> pode registrar pareceres vinculados a grifos, códigos ou hipóteses com sincronização bidirecional.
          </li>
          <li>
            <strong>Exportação Python / Pandas:</strong> na aba <a class="ext-link" href="#/relatorios">Relatórios &amp; Python</a>, baixe o JSON completo do projeto e utilize o script Python pré-configurado para gerar tabelas de frequência e matrizes cruzadas.
          </li>
        </ul>
      </div>

      ${this.lightboxImage
        ? html`
            <div
              class="lightbox"
              role="dialog"
              aria-modal="true"
              @click=${(e) => {
                if (e.target === e.currentTarget) this.lightboxImage = null
              }}
            >
              <img src=${this.lightboxImage.src} alt=${this.lightboxImage.alt} />
              <div class="lightbox-bar">
                <span>${this.lightboxImage.caption}</span>
                <button
                  type="button"
                  class="lightbox-close"
                  @click=${() => {
                    this.lightboxImage = null
                  }}
                >
                  Fechar ✕
                </button>
              </div>
            </div>
          `
        : nothing}
    `
  }
}

customElements.define('caqdas-app-docs-view', CaqdasAppDocsView)
