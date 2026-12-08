import test from 'node:test'
import assert from 'node:assert/strict'
import { FzlShareController, FzlMemoryShareAdapter } from '@fzl/webcomponents-lit/controllers'
import { DEFAULT_SHARE_ROLES } from '../src/services/share-utils.js'

test('FzlShareController gerencia membros, papéis, visibilidade e links via adaptador abstrato', async () => {
  const adapter = new FzlMemoryShareAdapter({ visibility: 'private', ownerEmail: 'wagner@unesp.br' })
  const ctrl = new FzlShareController(null, {
    adapter,
    roles: DEFAULT_SHARE_ROLES,
    autoLoad: false
  })

  let notifications = 0
  const unsub = ctrl.subscribe(() => {
    notifications++
  })

  await ctrl.refresh()
  assert.equal(ctrl.visibility, 'private')
  assert.equal(ctrl.members.length, 0)
  assert.equal(ctrl.can('advisor', 'add_advisor_notes'), true)
  assert.equal(ctrl.can('advisor', 'delete_corpus'), false)
  assert.equal(ctrl.can('viewer', 'edit_excerpts'), false)

  const invited = await ctrl.inviteMember({
    name: 'Profa. Orientadora',
    email: 'orientadora@unesp.br',
    role: 'advisor'
  })
  assert.equal(invited.role, 'advisor')
  assert.equal(ctrl.members.length, 1)

  await ctrl.updateMemberRole(invited.id, 'co_researcher')
  assert.equal(ctrl.members[0].role, 'co_researcher')

  await ctrl.setVisibility('public')
  assert.equal(ctrl.visibility, 'public')

  const link = await ctrl.createShareLink({
    targetType: 'document',
    targetId: 'doc-1',
    targetTitle: 'Entrevista 01',
    visibility: 'public',
    role: 'viewer'
  })
  assert.equal(link.requiresLogin, false)
  assert.equal(ctrl.links.length, 1)

  await ctrl.revokeShareLink(link.id)
  assert.equal(ctrl.links.length, 0)

  await ctrl.revokeMember(invited.id)
  assert.equal(ctrl.members.length, 0)
  assert.ok(notifications > 0)
  unsub()
})
