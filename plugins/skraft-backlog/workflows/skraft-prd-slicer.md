---
description: |
  Slices a PRD into a GitHub backlog from an issue labelled `skraft:prd-slicer`, one epic at a time:
  runs the skraft-prd-backlog dynamic workflow, asks every framing question in one comment, reads
  the product owner's answers and context from the next comment, proposes the epics, then, once
  `/skraft accept` validates them, the stories of one epic per run; `/skraft accept` creates that
  epic's issues and `/skraft next` cuts the next one. The PRD issue is closed after its last epic.
  The PRD is found from the issue (a file it names, the one PRD of the repository, or the issue
  body); it is never rewritten.

on:
  issues:
    types: [labeled]
  issue_comment:
    types: [created]
  workflow_dispatch:
    inputs:
      issue_number:
        description: Number of the PRD issue
        required: true
        type: string
      action:
        description: start, answer, accept or next
        required: false
        type: string
        default: start
      epic:
        description: With next, the epic to cut (EP-002); default the first one not published
        required: false
        type: string
  reaction: eyes
  status-comment: false
  skip-bots: [copilot, dependabot, renovate]
  permissions:
    contents: read
    issues: read
  steps:
    - name: Fetch the slicer script of this release
      uses: actions/checkout@v5
      with:
        github-server-url: https://github.com
        repository: SebastienDegodez/skraft-plugin
        ref: v2.0.0-alpha.118
        path: .skraft/skraft-plugin
        sparse-checkout: plugins/skraft-backlog/workflows/shared/skraft-prd-slicer.mjs
        sparse-checkout-cone-mode: false
        persist-credentials: false
    # Reads the event itself: another label, a comment from outside the team, a closed issue or
    # an issue without the label stops here.
    - name: Skip what does not ask for a slicing
      id: slicer_gate
      env:
        SLICER_ISSUE: ${{ inputs.issue_number }}
        SLICER_ACTION: ${{ inputs.action }}
        SLICER_EPIC: ${{ inputs.epic }}
      run: node .skraft/skraft-plugin/plugins/skraft-backlog/workflows/shared/skraft-prd-slicer.mjs gate --action "$SLICER_ACTION" --epic "$SLICER_EPIC"

jobs:
  pre-activation:
    outputs:
      todo: ${{ steps.slicer_gate.outputs.todo }}
      issue: ${{ steps.slicer_gate.outputs.issue }}
      action: ${{ steps.slicer_gate.outputs.action }}
      epic: ${{ steps.slicer_gate.outputs.epic }}

if: needs.pre_activation.outputs.todo == 'true'

# Consumer-owned: a repository on GitHub Enterprise sets its engine and network here and keeps
# the import (see the skraft-prd-slicer-core.md header).
engine: copilot
timeout-minutes: 90
tracker-id: skraft-prd-slicer

permissions:
  contents: read
  issues: read

imports:
  - uses: shared/skraft-prd-slicer-core.md
---

Follow the instructions of the SKRAFT PRD slicer above.
