import { describe, expect, it, vi } from 'vitest';
import { LegalHoldReleaseService, Roles, Statuses } from '../domain.mjs';

const actors = {
  officer: { id: 'hold-officer-1', role: Roles.HOLD_OFFICER },
  custodian: { id: 'custodian-1', role: Roles.EVIDENCE_CUSTODIAN },
  preservation: { id: 'preservation-1', role: Roles.PRESERVATION_REVIEWER },
  counsel: { id: 'counsel-1', role: Roles.LEGAL_COUNSEL },
  reviewer: { id: 'reviewer-1', role: Roles.ASSURANCE_REVIEWER }
};
const holdInput = { supplier: 'Atlas Components Ltd', matterReference: 'MAT-720-001', evidenceScope: 'quality certification evidence', protectedItemCount: 4, preservationDeadline: '2026-12-31T00:00:00.000Z' };
const build = () => { const persist = vi.fn(async () => {}); return { service: new LegalHoldReleaseService({ persist, now: () => '2026-08-23T00:00:00.000Z' }), persist }; };
const advanceToReleased = async (service) => {
  const imposed = await service.impose(actors.officer, holdInput);
  await service.acknowledge(imposed.id, actors.custodian, { acknowledgementReference: 'ACK-001', storageLocation: 'vault A' });
  await service.preserve(imposed.id, actors.preservation, { verifiedItemCount: 4, preservationProof: 'hash manifest H-001' });
  await service.requestRelease(imposed.id, actors.counsel, { conclusionReference: 'CON-001', legalRationale: 'Matter concluded and retention period satisfied.' });
  return service.release(imposed.id, actors.officer, { releaseReference: 'REL-001', dispositionInstruction: 'return to retention schedule' });
};

describe('LegalHoldReleaseService', () => {
  it('moves legal hold evidence through a controlled release and independent validation', async () => {
    const { service } = build();
    const released = await advanceToReleased(service);
    const validated = await service.validate(released.id, actors.reviewer, { outcome: 'confirmed', findings: 'Release followed the approved legal conclusion.' });
    expect(validated.status).toBe(Statuses.VALIDATED);
    expect(validated.audit).toHaveLength(6);
  });
  it('rejects preservation verification when evidence item counts differ', async () => {
    const { service } = build(); const imposed = await service.impose(actors.officer, holdInput);
    await service.acknowledge(imposed.id, actors.custodian, { acknowledgementReference: 'ACK-001', storageLocation: 'vault A' });
    await expect(service.preserve(imposed.id, actors.preservation, { verifiedItemCount: 3, preservationProof: 'hash manifest' })).rejects.toMatchObject({ code: 'PRESERVATION_COUNT_MISMATCH' });
  });
  it('enforces custody acknowledgement role boundaries', async () => {
    const { service } = build(); const imposed = await service.impose(actors.officer, holdInput);
    await expect(service.acknowledge(imposed.id, actors.officer, { acknowledgementReference: 'ACK-001', storageLocation: 'vault A' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('prevents a release request before preservation verification', async () => {
    const { service } = build(); const imposed = await service.impose(actors.officer, holdInput);
    await expect(service.requestRelease(imposed.id, actors.counsel, { conclusionReference: 'CON-001', legalRationale: 'Matter concluded.' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
  it('requires assurance review only after a hold release', async () => {
    const { service } = build(); const imposed = await service.impose(actors.officer, holdInput);
    await expect(service.validate(imposed.id, actors.reviewer, { outcome: 'confirmed', findings: 'No release.' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
  it('persists accepted mutations and exposes release work metrics', async () => {
    const { service, persist } = build(); const imposed = await service.impose(actors.officer, holdInput);
    await service.acknowledge(imposed.id, actors.custodian, { acknowledgementReference: 'ACK-001', storageLocation: 'vault A' });
    await service.preserve(imposed.id, actors.preservation, { verifiedItemCount: 4, preservationProof: 'hash manifest H-001' });
    expect(persist).toHaveBeenCalledTimes(3); expect(service.dashboard()).toMatchObject({ totalHolds: 1, awaitingLegalRelease: 1 });
  });
});

