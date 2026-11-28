# Permission model

Definitions live in `packages/permissions`. The full grant table is the
[permission matrix](../permission-matrix.md).

**Status:** the API enforces permissions and tenant scope for the account and organization
endpoints. Grants for later modules are defined but have no endpoints yet.

## Rules

- A role grant permits a _type_ of action. Each operation also checks organization, facility,
  branch and record ownership (resident assignment and guest links arrive in Phase 4).
- No wildcard grant exists. A new permission is denied to everyone until granted.
- Super Admin and HR Manager have no resident, clinical or billing access.
- Admin reads selected clinical records and cannot write them.
- Only Doctors prescribe and manage diagnoses. Only Nurses administer medication.
- Guests read linked residents only.
- Each account has exactly one role and one scope.

## Who manages which accounts

| Actor       | May create and change                                                             |
| ----------- | --------------------------------------------------------------------------------- |
| Super Admin | Super Admin, Admin (sees no other accounts)                                       |
| Admin       | Every role except Super Admin, Admin and Guest                                    |
| HR Manager  | As Admin, except HR Manager, Finance Officer, Facility Manager and Branch Manager |

Nobody changes their own account or roles through management screens. An account is manageable only
if every role it holds is manageable and inside the actor's scope. Guest accounts can be created
once resident links exist.

## Scope levels

| Level        | Roles                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------- |
| Platform     | Super Admin                                                                                 |
| Organization | Admin, HR Manager, Finance, Inventory, Maintenance, Transportation (may narrow to facility) |
| Facility     | All other roles                                                                             |
| Branch       | Branch Manager, Receptionist                                                                |

## Multiple roles

One role is in use at a time. HR Manager and Finance Officer cannot be combined. Changes to
privileged roles are audited as critical. A second-person approval step is **not implemented**.

## Structure management

| Action                                    | Who                                  |
| ----------------------------------------- | ------------------------------------ |
| Create or edit organizations              | Super Admin                          |
| Create facilities, change facility status | Super Admin, organization-wide Admin |
| Edit facility details                     | Admin of that facility               |
| Create branches, change branch status     | Admin of the facility                |

## Decisions awaiting product and clinical review

| Decision                                       | V1 behaviour                             | Current V2 default                        |
| ---------------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| Caregiver and Care Manager viewing medications | Allowed                                  | Not granted (not in their V1.0 page list) |
| HR Manager access to residents and medications | Allowed, including medication management | Removed, as the brief requires            |
| Who approves clinical alert thresholds         | Not present                              | Doctor only                               |
| Admin viewing vitals, diagnoses and allergies  | Broad access                             | Health reports and medications only       |
| Doctors creating incident reports              | Not defined                              | Read and review only                      |
| Nurses viewing laboratory requests             | Not defined                              | Not granted                               |
| HR Manager changing staff email addresses      | Allowed                                  | Allowed; the old address is notified      |
| Grants of the twelve new roles                 | Not present                              | First proposal; review each column        |
