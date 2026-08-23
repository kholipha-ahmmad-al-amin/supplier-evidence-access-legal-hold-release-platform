import { randomUUID } from 'node:crypto';

export const Roles = Object.freeze({
  HOLD_OFFICER: 'hold_officer',
  EVIDENCE_CUSTODIAN: 'evidence_custodian',
  PRESERVATION_REVIEWER: 'preservation_reviewer',
  LEGAL_COUNSEL: 'legal_counsel',
  ASSURANCE_REVIEWER: 'assurance_reviewer'
});

export const Statuses = Object.freeze({
  IMPOSED: 'imposed',
  ACKNOWLEDGED: 'acknowledged',
  PRESERVED: 'preserved',
  RELEASE_REQUESTED: 'release_requested',
  RELEASED: 'released',
  VALIDATED: 'validated'
});

export class DomainError extends Error {
  constructor(message, code = 'DOMAIN_RULE', statusCode = 422) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

const required = (value, label) => {
  if (typeof value !== 'string' || !value.trim()) throw new DomainError(`${label} is required.`, 'VALIDATION_ERROR', 400);
  return value.trim();
};

const positive = (value, label) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new DomainError(`${label} must be a positive integer.`, 'VALIDATION_ERROR', 400);
  return number;
};

export class LegalHoldReleaseService {
  constructor({ holds = [], persist = async () => {}, now = () => new Date().toISOString() } = {}) {
    this.holds = structuredClone(holds);
    this.persist = persist;
    this.now = now;
  }

  list(filters = {}) {
    return this.holds
      .filter((hold) => !filters.status || hold.status === filters.status)
      .filter((hold) => !filters.supplier || hold.supplier.toLowerCase().includes(filters.supplier.toLowerCase()))
      .map((hold) => structuredClone(hold));
  }

  get(holdId) { return structuredClone(this.#find(holdId)); }

  async impose(actor, input) {
    this.#requireRole(actor, Roles.HOLD_OFFICER);
    const now = this.now();
    const hold = {
      id: randomUUID(),
      supplier: required(input.supplier, 'supplier'),
      matterReference: required(input.matterReference, 'matterReference'),
      evidenceScope: required(input.evidenceScope, 'evidenceScope'),
      protectedItemCount: positive(input.protectedItemCount, 'protectedItemCount'),
      preservationDeadline: required(input.preservationDeadline, 'preservationDeadline'),
      status: Statuses.IMPOSED,
      custody: null,
      preservation: null,
      releaseRequest: null,
      release: null,
      validation: null,
      audit: [this.#event('legal_hold_imposed', actor, now, { matterReference: input.matterReference.trim() })]
    };
    this.holds.push(hold);
    await this.#commit();
    return this.get(hold.id);
  }

  async acknowledge(holdId, actor, input) {
    return this.#transition(holdId, actor, {
      role: Roles.EVIDENCE_CUSTODIAN, from: Statuses.IMPOSED, to: Statuses.ACKNOWLEDGED, event: 'custodian_acknowledged',
      apply: (hold) => {
        hold.custody = { acknowledgementReference: required(input.acknowledgementReference, 'acknowledgementReference'), storageLocation: required(input.storageLocation, 'storageLocation') };
        return structuredClone(hold.custody);
      }
    });
  }

  async preserve(holdId, actor, input) {
    return this.#transition(holdId, actor, {
      role: Roles.PRESERVATION_REVIEWER, from: Statuses.ACKNOWLEDGED, to: Statuses.PRESERVED, event: 'preservation_verified',
      apply: (hold) => {
        const verifiedItemCount = positive(input.verifiedItemCount, 'verifiedItemCount');
        if (verifiedItemCount !== hold.protectedItemCount) throw new DomainError('verifiedItemCount must match protectedItemCount.', 'PRESERVATION_COUNT_MISMATCH');
        hold.preservation = { verifiedItemCount, preservationProof: required(input.preservationProof, 'preservationProof') };
        return structuredClone(hold.preservation);
      }
    });
  }

  async requestRelease(holdId, actor, input) {
    return this.#transition(holdId, actor, {
      role: Roles.LEGAL_COUNSEL, from: Statuses.PRESERVED, to: Statuses.RELEASE_REQUESTED, event: 'legal_release_requested',
      apply: (hold) => {
        hold.releaseRequest = { conclusionReference: required(input.conclusionReference, 'conclusionReference'), legalRationale: required(input.legalRationale, 'legalRationale') };
        return structuredClone(hold.releaseRequest);
      }
    });
  }

  async release(holdId, actor, input) {
    return this.#transition(holdId, actor, {
      role: Roles.HOLD_OFFICER, from: Statuses.RELEASE_REQUESTED, to: Statuses.RELEASED, event: 'legal_hold_released',
      apply: (hold) => {
        hold.release = { releaseReference: required(input.releaseReference, 'releaseReference'), dispositionInstruction: required(input.dispositionInstruction, 'dispositionInstruction') };
        return structuredClone(hold.release);
      }
    });
  }

  async validate(holdId, actor, input) {
    return this.#transition(holdId, actor, {
      role: Roles.ASSURANCE_REVIEWER, from: Statuses.RELEASED, to: Statuses.VALIDATED, event: 'release_validated',
      apply: (hold) => {
        const outcome = required(input.outcome, 'outcome').toLowerCase();
        if (!['confirmed', 'exception'].includes(outcome)) throw new DomainError('outcome must be confirmed or exception.', 'VALIDATION_ERROR', 400);
        hold.validation = { outcome, findings: required(input.findings, 'findings') };
        return structuredClone(hold.validation);
      }
    });
  }

  dashboard() {
    const byStatus = Object.fromEntries(Object.values(Statuses).map((status) => [status, 0]));
    this.holds.forEach((hold) => { byStatus[hold.status] += 1; });
    return { totalHolds: this.holds.length, byStatus, awaitingLegalRelease: byStatus.preserved, awaitingValidation: byStatus.released };
  }

  #find(holdId) {
    const hold = this.holds.find((candidate) => candidate.id === holdId);
    if (!hold) throw new DomainError('Legal hold was not found.', 'NOT_FOUND', 404);
    return hold;
  }

  #requireRole(actor, role) {
    if (!actor?.id || actor.role !== role) throw new DomainError(`Only ${role} may perform this action.`, 'FORBIDDEN', 403);
  }

  async #transition(holdId, actor, specification) {
    this.#requireRole(actor, specification.role);
    const hold = this.#find(holdId);
    if (hold.status !== specification.from) throw new DomainError(`Hold must be ${specification.from} before this action.`, 'INVALID_STATE');
    const now = this.now();
    const detail = specification.apply(hold);
    hold.status = specification.to;
    hold.audit.push(this.#event(specification.event, actor, now, detail));
    await this.#commit();
    return this.get(hold.id);
  }

  #event(type, actor, occurredAt, detail) { return { id: randomUUID(), type, actorId: actor.id, actorRole: actor.role, occurredAt, detail }; }
  async #commit() { await this.persist({ holds: this.holds }); }
}

