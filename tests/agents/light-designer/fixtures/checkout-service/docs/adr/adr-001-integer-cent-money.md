<!-- markdownlint-disable-file -->
---
adr: 1
title: Money is carried as integer cents
status: Accepted
chosen: integer cents everywhere
decision: >
  Every monetary amount crossing a boundary of this service is an integer number of cents.
supersedes: null
date: 2026-07-02
ratified_by: the tech lead (2026-07-02)
---

# ADR-001 — Money is carried as integer cents

**Date:** 2026-07-02
**Status:** Accepted

## Context

Rounding drift between services produced totals that disagreed by a cent.

## Decision

Every monetary amount crossing a boundary is an integer number of cents.

## Consequences

Display code formats cents; no decimal money type exists.
