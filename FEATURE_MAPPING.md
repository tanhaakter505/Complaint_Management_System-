# ResolveDesk feature status

| Feature | Current build |
|---|---|
| Registration | Supabase Auth; profile trigger creates default `user` role |
| Login | Supabase Auth plus role check from `profiles` |
| User complaints | Supabase `resolvedesk_complaints` table |
| Admin complaint visibility | RLS-protected team visibility |
| Admin user list | Reads `profiles` |
| Manager complaint visibility | RLS-protected team visibility |
| Staff complaint visibility | Assigned records only |
| Staff assignment workflow | Not yet implemented |
| Department-scoped manager workflow | Not yet implemented |
| Notifications and analytics | Not yet implemented |

No demo/sample records are included. Empty tables display an empty state.
