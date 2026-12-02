import test from 'node:test'
import assert from 'node:assert/strict'
import { BARDIN_THEORY_FRAMEWORK, INITIAL_STUDY_NOTES } from '../src/services/bardin-theory-data.js'

const PAGE_CITATION_RE = /BARDIN,\s*2011,\s*p\.\s*\d+/

test('BARDIN_THEORY_FRAMEWORK inclui referência da edição 2011 (279 p.) e definição clássica com página', () => {
  assert.match(BARDIN_THEORY_FRAMEWORK.editionReference, /BARDIN,\s*Laurence/)
  assert.match(BARDIN_THEORY_FRAMEWORK.editionReference, /Edições 70,\s*2011/)
  assert.match(BARDIN_THEORY_FRAMEWORK.editionReference, /279 p\./)
  assert.match(BARDIN_THEORY_FRAMEWORK.classicDefinition, /BARDIN,\s*2011,\s*p\.\s*48/)
  assert.match(BARDIN_THEORY_FRAMEWORK.classicCitation, PAGE_CITATION_RE)
})

test('todas as modalidades, fases, etapas, regras, guia temático e matriz possuem citação com página de Bardin (2011)', () => {
  assert.ok(BARDIN_THEORY_FRAMEWORK.modalities.length > 0)
  for (const mod of BARDIN_THEORY_FRAMEWORK.modalities) {
    assert.match(mod.citation, PAGE_CITATION_RE, `Modalidade sem citação de página: ${mod.name}`)
  }

  assert.equal(BARDIN_THEORY_FRAMEWORK.phases.length, 3)
  for (const phase of BARDIN_THEORY_FRAMEWORK.phases) {
    assert.match(phase.citation, PAGE_CITATION_RE, `Fase sem citação de página: ${phase.title}`)
    assert.match(phase.rulesTitle, /BARDIN,\s*2011,\s*p\.\s*\d+/, `Título de regras sem página: ${phase.rulesTitle}`)
    for (const step of phase.steps) {
      assert.match(step.citation, PAGE_CITATION_RE, `Etapa sem citação de página: ${step.name}`)
    }
    for (const rule of phase.rules) {
      assert.match(rule.citation, PAGE_CITATION_RE, `Regra sem citação de página: ${rule.name}`)
    }
  }

  const guide = BARDIN_THEORY_FRAMEWORK.thematicRelationsGuide
  assert.match(guide.citation, /p\.\s*135/)
  assert.match(guide.citation, /p\.\s*259–274/)
  for (const pillar of guide.pillars) {
    assert.match(pillar.citation, PAGE_CITATION_RE, `Pilar sem citação de página: ${pillar.title}`)
  }
  for (const row of guide.relationLegend) {
    assert.match(row.citation, PAGE_CITATION_RE, `Ligação sem citação de página: ${row.relation}`)
  }

  for (const row of BARDIN_THEORY_FRAMEWORK.softwareMapping) {
    assert.match(row.citation, PAGE_CITATION_RE, `Matriz sem citação de página: ${row.bardinConcept}`)
  }
})

test('INITIAL_STUDY_NOTES que referenciam Bardin incluem indicação de página', () => {
  for (const note of INITIAL_STUDY_NOTES) {
    if (/BARDIN/i.test(note.citationText)) {
      assert.match(note.citationText, /BARDIN.*2011.*p\.\s*\d+/i, `Nota sem página de Bardin: ${note.id}`)
    }
  }
})
