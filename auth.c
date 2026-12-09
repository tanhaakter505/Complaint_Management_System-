#include "common.h"

/* Security and hidden-password helper functions */
unsigned long long makeHash(char text[], char salt[]) {
    unsigned long long h = 14695981039346656037ULL;   // shuru er number

    for (int round = 0; round < 1000; round++) {
        for (int i = 0; salt[i] != '\0'; i++) {
            h = h ^ (unsigned char)salt[i];
            h = h * 1099511628211ULL;
        }
        for (int i = 0; text[i] != '\0'; i++) {
            h = h ^ (unsigned char)text[i];
            h = h * 1099511628211ULL;
        }
    }
    return h;
}

void encryptPassword(char plain[], char out[]) {
    char salt[20];
    unsigned int s = ((unsigned int)rand() << 16) ^ (unsigned int)rand();   // random salt

    sprintf(salt, "%08x", s);
    sprintf(out, "%s$%016llx", salt, makeHash(plain, salt));
}

int checkPassword(char plain[], char saved[]) {
    char salt[20];
    char again[50];

    strncpy(salt, saved, 8);      // saved er prothom 8 ta char = salt
    salt[8] = '\0';

    sprintf(again, "%s$%016llx", salt, makeHash(plain, salt));
    return strcmp(again, saved) == 0;
}

int getKey() {
#ifdef _WIN32
    int c = getch();//special key hole 0/224 return kore, normal key hole char return kore
    if (c == 0 || c == 224) {   // arrow key ignore
        getch();
        return 0;
    }
    return c;
#else
    struct termios old, raw;
    char c;
    tcgetattr(0, &old);
    raw = old;
    raw.c_lflag &= ~(ICANON | ECHO);   // echo bondho, Enter chara key pabo
    tcsetattr(0, TCSANOW, &raw);
    int r = (int)read(0, &c, 1);
    tcsetattr(0, TCSANOW, &old);
    if (r <= 0)
        return '\n';
    return c;
#endif
}

void readPassword(char prompt[], char pass[]) { //hidden password input with show/hide option
    int len = 0;
    int show = 0;     // 0 = * dekhabo, 1 = asol password dekhabo

    printf("%s (TAB = show/hide): ", prompt);
    fflush(stdout);

    while (1) {
        int c = getKey();

        if (c == '\r' || c == '\n') {         // Enter
            break;
        }
        else if (c == '\t') {                 // TAB: show/hide
            for (int i = 0; i < len; i++)
                printf("\b \b");              // ager gulo mucha
            show = !show;
            for (int i = 0; i < len; i++) {
                if (show) putchar(pass[i]);
                else putchar('*');
            }
            fflush(stdout);
        }
        else if (c == 8 || c == 127) {        // Backspaceer kaj
            if (len > 0) {
                len--;
                printf("\b \b");
                fflush(stdout);
            }
        }
        else if (c > 32 && c < 127 && len < 49) {   // normal character
            pass[len] = (char)c;
            len++;
            if (show) putchar(c);
            else putchar('*');
            fflush(stdout);
        }
    }
    pass[len] = '\0';
    printf("\n");
}


int validGmail(char emailname[]) {
    int len = strlen(emailname);

    if (len < 11) {   // gmail er minimum length 11
        return 0;
    }

    if (strcmp(emailname + len - 10, "@gmail.com") == 0) {   // sheshe @gmail.com ache kina
        return 1;
    }
    else {
        return 0;
    }
}

void registration() {

    if (totalUsers >= MAX) {
        printf(RED"User limit reached!\n"RESET);
        return;
    }

    struct User x;
    char pass[50];
    char answer[50];

    printf(MAGENTA"\n****--- REGISTRATION ---****\n"RESET);

    printf(BLUE"Enter Name: "RESET);
    scanf(" %49s", x.name);

    printf(BLUE"Enter Gmail: "RESET);
    scanf("%99s", x.email);

    if (validGmail(x.email) == 0) {
        printf(YELLOW"Only Gmail is allowed!\n"RESET);
        return;
    }

    if (strcmp(x.email, "admin@gmail.com") == 0) {   // admin er email onno keu nite parbe na
        printf(RED"This email is reserved!\n"RESET);
        return;
    }

    if (findUser(x.email) != -1) {   // age theke registered kina
        printf(RED"Email already registered!\n"RESET);
        return;
    }

    readPassword(GREEN"Enter Password"RESET, pass);
    encryptPassword(pass, x.password);        // encrypt kore save

    printf(GREEN"\nSelect Role:\n"RESET);
    printf(BLUE"1. User\n"RESET);
    printf(BLUE"2. Support Staff\n"RESET);
    printf(BLUE"3. Department Manager\n"RESET);

    int choice = getNumber();

    if (choice == 1)
        strcpy(x.role, "User");
    else if (choice == 2)
        strcpy(x.role, "Support Staff");
    else if (choice == 3)
        strcpy(x.role, "Department Manager");
    else {
        printf(RED"Invalid Role!\n"RESET);
        return;
    }

    printf("Security Question: What is your favorite color?\n");
    readPassword(GREEN"Enter Security Question Answer"RESET, answer);
    encryptPassword(answer, x.security_answer);
    printf(GREEN"Security Question Answer Saved!\n"RESET);

    x.reset_count = 0;
    x.status = 0;   // Pending, admin approve korle 1 hobe
    x.failed_attempts = 0;
    x.lock_until = 0;

    users[totalUsers] = x;
    totalUsers++;

    printf(GREEN"\nRegistration Successful!\n"RESET);
    printf(GREEN"Waiting for Admin Approval.\n"RESET);
}

void forgotPassword() {

    char email[100];
    char answer[50];
    char newPass[50];
    char confirmPass[50];

    printf(RED"\n--- FORGOT PASSWORD ---\n"RESET);

    printf(BLUE"Enter Gmail: "RESET);
    scanf("%99s", email);

    int found = findUser(email);

    if (found == -1) {
        printf(RED"Gmail Not Found!\n"RESET);
        return;
    }

    printf(GREEN"Security Question: What is your favorite color?\n"RESET);
    readPassword(GREEN"Enter Answer"RESET, answer);

    if (!checkPassword(answer, users[found].security_answer)) {
        printf(RED"Wrong Security Answer!\n"RESET);
        return;
    }

    printf(GREEN"Security Answer Verified!\n"RESET);

    readPassword(GREEN"Enter New Password"RESET, newPass);
    readPassword(GREEN"Confirm New Password"RESET, confirmPass);

    if (strcmp(newPass, confirmPass) != 0) {
        printf(RED"Password Does Not Match!\n"RESET);
        return;
    }

    encryptPassword(newPass, users[found].password);
    users[found].failed_attempts = 0;
    users[found].lock_until = 0;
    users[found].reset_count++;

    printf("Password Reset Successful!\n");
}

void login() {

    char email[100], password[50];

    printf(BLUE"\n--- LOGIN ---\n"RESET);

    printf(BLUE"Enter Gmail: "RESET);
    scanf("%99s", email);

    int found = findUser(email);

    if (found == -1) {
        printf(RED"Gmail Not Found!\n"RESET);
        return;
    }

    // Account lock ache kina
    time_t currentTime = time(NULL);

    if (currentTime < users[found].lock_until) {

        int remaining = (int)difftime(users[found].lock_until, currentTime);

        if (remaining < 1)
            remaining = 1;

        printf(RED"Account Locked!\n"RESET);
        printf(RED"Try Again After %d Seconds.\n"RESET, remaining);

        return;
    }

    // Lock er somoy shesh hole abar thik kore dei
    if (users[found].lock_until != 0) {
        users[found].lock_until = 0;
        users[found].failed_attempts = 0;
    }

    readPassword(BLUE"Enter Password"RESET, password);

    // Password thik kina
    if (!checkPassword(password, users[found].password)) {

        users[found].failed_attempts++;

        printf(RED"Wrong Password!\n"RESET);

        if (users[found].failed_attempts >= 3) {

            users[found].lock_until = time(NULL) + 30;

            printf("\nToo Many Wrong Attempts!\n");
            printf(RED"Account Locked For 30 Seconds.\n"RESET);
        }
        else {
            printf(RED"Remaining Attempts: %d\n"RESET, 3 - users[found].failed_attempts);
        }

        return;
    }

    // Password thik
    users[found].failed_attempts = 0;

    if (users[found].status == 0) {
        printf(CYAN"Waiting for Admin Approval!\n"RESET);
        return;
    }
    else if (users[found].status == 2) {
        printf(RED"Your Account is Rejected!\n"RESET);
        return;
    }
    else if (users[found].status == 3) {
        printf(RED"Your Account is Blocked by Admin!\n"RESET);
        return;
    }

    printf(GREEN"\nLogin Successful!\n"RESET);
    printf(BLUE"Welcome %s\n"RESET, users[found].name);
    printf(YELLOW"Your Role: %s\n"RESET, users[found].role);

    // Role dekhe dashboard khule
    if (strcmp(users[found].role, "User") == 0)
        userDashboard(found);
    else if (strcmp(users[found].role, "Support Staff") == 0)
        staffDashboard(found);
    else
        managerDashboard(found);
}

/* Change password is part of authentication/security. */
void changePassword(int u) {
    char oldPass[50], newPass[50];

    printf("\n--- CHANGE PASSWORD ---\n");
    readPassword(BLUE"Enter Old Password"RESET, oldPass);

    if (!checkPassword(oldPass, users[u].password)) {
        printf(RED"Wrong Old Password!\n"RESET);
        return;
    }

    readPassword(BLUE"Enter New Password"RESET, newPass);
    encryptPassword(newPass, users[u].password);
    printf(GREEN"Password Changed!\n"RESET);
}
