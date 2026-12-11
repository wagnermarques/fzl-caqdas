import { html } from 'lit'
import './styles/app.css'
import 'fzl-fund-appshell--lit/styles/theme.css'
import '@fzl/design-tokens/tokens.css'
import { createAppShell, pattern, authService } from 'fzl-fund-appshell--lit'
import { researchStorage } from './services/storage-service.js'
import { clearCachedCloudTokens, CaqdasPersonalCloudDocsController } from './controllers/caqdas-controllers.js'
import { purgeLegacyGlobalData, setCloudTokenProvider } from './services/user-data-service.js'
import { startBackgroundSync } from './services/background-sync-service.js'
import { clearNotebookSessionToken } from './services/notebook-sync-service.js'
import './services/role-session-service.js'

// Dados antigos sem escopo de usuário: descartados (decisão do usuário; serão reinseridos).
purgeLegacyGlobalData()

// Token para apagar arquivos na nuvem (lixeira do Drive/OneDrive) a partir do corpus.
let cloudTokenController = null
setCloudTokenProvider((provider) => {
  cloudTokenController ??= new CaqdasPersonalCloudDocsController(null)
  return cloudTokenController.resolveCloudAccessToken(provider)
})

// Sincroniza Client IDs válidos declarados localmente sem sobrescrever o appshell.config.js com valores vazios/inválidos
const initialCloudCfg = researchStorage.getCloudSyncConfig()
const storedGoogleId = typeof initialCloudCfg.googleClientId === 'string' ? initialCloudCfg.googleClientId.trim() : ''
const storedMicrosoftId = typeof initialCloudCfg.microsoftClientId === 'string' ? initialCloudCfg.microsoftClientId.trim() : ''
const hasValidStoredGoogleId =
  storedGoogleId.endsWith('.apps.googleusercontent.com') && storedGoogleId.length > '.apps.googleusercontent.com'.length
const hasValidStoredMsId = /^[0-9a-f-]{8,}$/i.test(storedMicrosoftId)

// Import Views
import './views/caqdas-home-view.js'
import './views/caqdas-projects-view.js'
import './views/caqdas-sources-view.js'
import './views/caqdas-google-docs-view.js'
import './views/caqdas-coding-view.js'
import './views/caqdas-graph-view.js'
import './views/caqdas-codebook-view.js'
import './views/caqdas-matrix-view.js'
import './views/caqdas-memos-view.js'
import './views/caqdas-hypotheses-view.js'
import './views/caqdas-reports-view.js'
import './views/caqdas-theory-view.js'
import './views/caqdas-app-docs-view.js'
import './views/caqdas-persistence-config-view.js'
import './views/caqdas-shared-doc-view.js'
import './views/caqdas-share-team-view.js'
import './views/caqdas-invite-accept-view.js'
import './views/caqdas-meeting-view.js'
import './components/caqdas-cloud-status-drawer-widget.js'

createAppShell({
  mount: '#app',
  footerItems: () => html`
    <a
      href="./privacy.html"
      target="_blank"
      rel="noopener noreferrer"
      style="color: inherit; text-decoration: underline;"
    >Privacidade</a>
    ·
    <a
      href="https://wagnermarques.github.io/terms.html"
      target="_blank"
      rel="noopener noreferrer"
      style="color: inherit; text-decoration: underline;"
    >Termos</a>
    ·
    <a
      href="https://wagnermarques.github.io/?app=caqdas"
      target="_blank"
      rel="noopener noreferrer"
      style="color: inherit; text-decoration: underline;"
    >FZL Apps</a>
  `,
  ...(hasValidStoredGoogleId || hasValidStoredMsId
    ? {
        socialAuth: {
          enabled: true,
          ...(hasValidStoredGoogleId ? { googleClientId: storedGoogleId } : {}),
          ...(hasValidStoredMsId ? { microsoftClientId: storedMicrosoftId } : {}),
        },
      }
    : {}),
  on: {
    'auth:login': ({ user, reason }) => {
      researchStorage.syncProviderFromAuthUser(user)
      console.info(`[FZL CAQDAS] Usuário autenticado (${reason || 'sessão'}):`, user?.name, user?.email, user?.provider)
    },
    'auth:logout': ({ reason }) => {
      clearCachedCloudTokens()
      clearNotebookSessionToken()
      researchStorage.resetProviderWhenUnauthenticated(null)
      console.info(`[FZL CAQDAS] Sessão encerrada (${reason || 'manual'})`)
    },
  },
  home: () => html`<caqdas-home-view></caqdas-home-view>`,
  routes: [
    {
      name: 'projetos',
      title: 'Projetos & Filtros de Corpus',
      match: pattern('/projetos'),
      render: () => html`<caqdas-projects-view></caqdas-projects-view>`
    },
    {
      name: 'fontes',
      match: pattern('/fontes'),
      render: () => html`<caqdas-sources-view></caqdas-sources-view>`
    },
    {
      name: 'google-docs',
      title: 'Editor Google Docs',
      match: pattern('/google-docs'),
      render: () => html`<caqdas-google-docs-view></caqdas-google-docs-view>`
    },
    {
      name: 'hipoteses',
      title: 'Hipóteses de Pesquisa (Bardin)',
      match: pattern('/hipoteses'),
      render: () => html`<caqdas-hypotheses-view></caqdas-hypotheses-view>`
    },
    {
      name: 'codificacao',
      match: pattern('/codificacao'),
      render: () => html`<caqdas-coding-view></caqdas-coding-view>`
    },
    {
      name: 'grafo-marcacoes',
      match: pattern('/grafo-marcacoes'),
      render: () => html`<caqdas-graph-view></caqdas-graph-view>`
    },
    {
      name: 'codebook',
      match: pattern('/codebook'),
      render: () => html`<caqdas-codebook-view></caqdas-codebook-view>`
    },
    {
      name: 'comparativo',
      match: pattern('/comparativo'),
      render: () => html`<caqdas-matrix-view></caqdas-matrix-view>`
    },
    {
      name: 'memos',
      match: pattern('/memos'),
      render: () => html`<caqdas-memos-view></caqdas-memos-view>`
    },
    {
      name: 'relatorios',
      match: pattern('/relatorios'),
      render: () => html`<caqdas-reports-view></caqdas-reports-view>`
    },
    {
      name: 'teoria-bardin',
      match: pattern('/teoria-bardin'),
      render: () => html`<caqdas-theory-view></caqdas-theory-view>`
    },
    {
      name: 'documentacao-app',
      match: pattern('/documentacao-app'),
      render: () => html`<caqdas-app-docs-view></caqdas-app-docs-view>`
    },
    {
      name: 'config-persistencia',
      title: 'Persistência & Sincronização',
      crumb: ['Config', 'Persistência & Nuvem'],
      match: pattern('/config/persistencia'),
      render: () => html`<caqdas-persistence-config-view></caqdas-persistence-config-view>`
    },
    {
      name: 'compartilhado-doc',
      title: 'Documento Compartilhado & Grifos',
      match: pattern('/compartilhado/doc'),
      render: () => html`<caqdas-shared-doc-view></caqdas-shared-doc-view>`
    },
    {
      name: 'compartilhamento',
      title: 'Equipe, Papéis & Compartilhamento',
      match: pattern('/compartilhamento'),
      render: () => html`<caqdas-share-team-view></caqdas-share-team-view>`
    },
    {
      name: 'convite',
      title: 'Aceitar Convite de Projeto',
      match: pattern('/convite'),
      render: () => html`<caqdas-invite-accept-view></caqdas-invite-accept-view>`
    },
    {
      name: 'reuniao',
      title: 'Reunião Online & Orientação',
      crumb: ['Comunicação', 'Reunião online'],
      match: (segments, query) =>
        pattern('/reuniao/:room')(segments, query) ?? pattern('/reuniao')(segments, query),
      render: ({ params, query }) =>
        html`<caqdas-meeting-view room-id=${params?.room ?? ''} expires-at=${query?.exp ?? ''}></caqdas-meeting-view>`
    }
  ],
  drawer: {
    configHeader: () => html`<caqdas-cloud-status-drawer-widget></caqdas-cloud-status-drawer-widget>`,
    configItems: (shell) => html`
      <md-list-item
        type="button"
        @click=${() => {
          if (shell) shell._drawerOpen = false
          window.location.hash = '#/config/persistencia'
        }}
      >
        <md-icon slot="start">cloud_sync</md-icon>
        Persistência &amp; Sincronização (Nuvem)
      </md-list-item>
    `,
    sections: [
      {
        id: 'theory-section',
        label: 'Referencial Metodológico',
        items: [
          { label: 'Teoria: Análise de Bardin', href: '#/teoria-bardin', icon: 'school' }
        ]
      },
      {
        id: 'corpus-section',
        label: 'Corpus & Materiais',
        items: [
          { label: 'Visão Geral (Dashboard)', href: '#/', icon: 'dashboard' },
          { label: 'Projetos & Filtros de Corpus', href: '#/projetos', icon: 'workspaces' },
          { label: 'Equipe, Papéis & Compartilhamento', href: '#/compartilhamento', icon: 'group_add' },
          { label: 'Fontes & Documentos', href: '#/fontes', icon: 'folder_open' },
          { label: 'Editar no Google Docs', href: '#/google-docs', icon: 'description' }
        ]
      },
      {
        id: 'analysis-section',
        label: 'Análise Qualitativa',
        items: [
          { label: 'Hipóteses de Pesquisa (Bardin)', href: '#/hipoteses', icon: 'lightbulb' },
          { label: 'Área de Codificação', href: '#/codificacao', icon: 'edit_note' },
          { label: 'Grafo de Marcações', href: '#/grafo-marcacoes', icon: 'hub' },
          { label: 'Livro de Códigos (Codebook)', href: '#/codebook', icon: 'account_tree' },
          { label: 'Matriz Comparativa', href: '#/comparativo', icon: 'compare_arrows' },
          { label: 'Memos & Diário de Bordo', href: '#/memos', icon: 'sticky_note_2' }
        ]
      },
      {
        id: 'outputs-section',
        label: 'Saídas & Integração',
        items: [
          { label: 'Relatórios & Python/Pandas', href: '#/relatorios', icon: 'analytics' }
        ]
      },
      {
        id: 'communication-section',
        label: 'Comunicação',
        items: [
          { label: 'Reunião online', href: '#/reuniao', icon: 'video_call' }
        ]
      },
      {
        id: 'account-section',
        label: 'Acesso & Configurações',
        items: [
          { label: 'Minha Conta / Perfil', href: '#/conta', icon: 'account_circle' },
          { label: 'Login Social (Google / Microsoft)', href: '#/conta/entrar', icon: 'login' },
          { label: 'Persistência & Sincronização (Nuvem)', href: '#/config/persistencia', icon: 'cloud_sync' }
        ]
      },
      {
        id: 'help-section',
        label: 'Ajuda & Operação',
        items: [
          { label: 'Documentação do Aplicativo', href: '#/documentacao-app', icon: 'help_center' }
        ]
      }
    ]
  }
})

// Inicia sincronização em background do repositório privado do GitHub (marcações, documentos e grafo)
startBackgroundSync()

// Garante ajuste automático de persistência (GDrive / OneDrive quando autenticado; Local quando deslogado)
authService.subscribe((user, reason) => {
  if (reason === 'socialAuthConfig') return
  if (user) {
    researchStorage.syncProviderFromAuthUser(user)
  } else {
    clearCachedCloudTokens()
    researchStorage.resetProviderWhenUnauthenticated(null)
  }
})
