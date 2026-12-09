COMPLAINT MANAGEMENT SYSTEM — REQUESTED 6-MODULE FORMAT

Exactly six .c files:
1. main.c    - Main Menu and main() only.
2. auth.c    - Registration, Login, Forgot Password, Change Password,
               Password Encryption/Checking, and Hidden Password input.
3. admin.c   - All Admin functions.
4. staff.c   - All Support Staff functions.
5. user.c    - All User functions.
6. manager.c - All Department Manager functions.

Supporting header files:
- common.h      - Shared structures, constants, declarations, and prototypes.
- common_impl.h - Shared global data, CSV read/write functions, and common
                  helper implementations. It is included only by main.c,
                  keeping main.c's actual C code limited to main().

CSV files:
- users.csv
- complaints.csv
- notices.csv

Compile from this folder:
gcc main.c auth.c admin.c staff.c user.c manager.c -o CMS.exe

Run on Windows:
CMS.exe

IMPORTANT:
- Compile all six .c files together.
- Keep the CSV and header files in this same folder.
- Do not compile common_impl.h separately.
