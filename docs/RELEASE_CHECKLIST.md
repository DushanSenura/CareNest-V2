# Release checklist

## Code

- [ ] `pnpm format:check`, `lint`, `typecheck`, `test`, `test:integration`, `test:e2e`, `build`
- [ ] `pnpm audit --prod --audit-level high` reports nothing
- [ ] CI has passed on GitHub for the release commit
- [ ] Version and [CHANGELOG](../CHANGELOG.md) updated

## Data and operation

- [ ] Backup taken and verified; restore rehearsed on a separate installation
- [ ] Backups copied off the server; encryption and audit keys stored separately
- [ ] Migrations applied with `migrate deploy`; audit integrity verified
- [ ] TLS, secrets, firewall and monitoring in place; development login absent

## Approvals outside the code

- [ ] Clinical and medication safety sign-off
- [ ] Privacy and regulatory assessment
- [ ] Independent security review
- [ ] Payroll and accounting review
- [ ] Testing on real devices and screen readers
- [ ] Licence decided
