# Original C → Web Edition Feature Mapping

| Original C module / function area | Web edition location |
|---|---|
| `user.c` registration, login and forgot password | Register, Sign in and Forgot password pages in `index.php` |
| `user_complaint.c` submit, list and track | User dashboard, New complaint page and Complaint details |
| `user_complaint_manage.c` edit, cancel, rating, reopen, Me Too, reminder and statistics | Complaint details and User dashboard |
| `staff.c` assigned list, urgent list, performance and history | Staff dashboard and Reports |
| `staff_complaint.c` start, resolve, reply and escalation | Complaint details → Staff actions |
| `manager.c` manual/automatic assignment, notices and reports | Manager dashboard and Reports |
| `manager_complaint.c` priority, reject, overdue, close and escalation handling | Manager dashboard and Complaint details |
| `admin.c`, `admin_department.c`, `admin_complaint.c` | Admin dashboard, approvals, account controls, reports and broadcast notices |
| `common.h` structures, role/status/category definitions | `database/cms.sql` schema and PHP helper functions in `config.php` |
| CSV persistence (`users.csv`, `complaints.csv`, `notices.csv`) | MySQL tables: `users`, `complaints`, `notifications`, `complaint_votes` |

The web application is a functional translation of the original project's core business rules and role workflows. The C source is included unchanged (except renaming `main(1).c` to `main.c`) in `original_c_source/` for review.
