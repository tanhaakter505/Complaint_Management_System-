/* Shared implementation: global data, CSV persistence, and common helpers.
   Included only by main.c so the project still has exactly .c files. */

/* Shared global data */
struct User users[MAX];
struct Complaint complaints[MAX_COMPLAINTS];
struct Notice notices[MAX_NOTICES];

int totalUsers = 0;
int totalComplaints = 0;
int totalNotices = 0;
int nextComplaintId = 1001;

const char *statusText[6] = {"Pending", "Assigned", "In Progress", "Resolved", "Closed", "Rejected"};
const char *priorityText[4] = {"", "Low", "Medium", "High"};
const char *categoryText[5] = {"Technical", "Billing", "Service", "Facility", "Other"};
const char *userStatusText[4] = {"Pending", "Approved", "Rejected", "Blocked"};

/* CSV file storage functions */
void writeText(FILE *f, char text[]) {
    for (int i = 0; text[i] != '\0'; i++) {
        if (text[i] == ',')
            fputc(';', f);
        else if (text[i] == '\n')
            fputc(' ', f);
        else
            fputc(text[i], f);
    }
}

int splitLine(char line[], char field[][256], int maxField) {
    int n = 0, k = 0;

    for (int i = 0; ; i++) {
        if (line[i] == ',' || line[i] == '\0') {
            field[n][k] = '\0';
            n++;
            k = 0;
            if (line[i] == '\0' || n >= maxField)
                break;
        }
        else if (k < 255) {
            field[n][k] = line[i];
            k++;
        }
    }
    return n;
}

void saveAll() {
    FILE *f;

    // ---- users.csv ----
    f = fopen("users.csv", "w");
    if (f != NULL) {
        fprintf(f, "name,email,password,role,status,security_answer,reset_count,failed_attempts,lock_until\n");
        for (int i = 0; i < totalUsers; i++) {
            writeText(f, users[i].name);            fputc(',', f);
            writeText(f, users[i].email);           fputc(',', f);
            fprintf(f, "%s,", users[i].password);
            writeText(f, users[i].role);            fputc(',', f);
            fprintf(f, "%d,", users[i].status);
            fprintf(f, "%s,", users[i].security_answer);
            fprintf(f, "%d,%d,%lld\n", users[i].reset_count, users[i].failed_attempts,
                    (long long)users[i].lock_until);
        }
        fclose(f);
    }

    // ---- complaints.csv ----
    f = fopen("complaints.csv", "w");
    if (f != NULL) {
        fprintf(f, "id,title,description,category,priority,status,user_email,staff_email,anonymous,rating,feedback,remark,created_at,me_too,escalated,voters\n");
        for (int i = 0; i < totalComplaints; i++) {
            fprintf(f, "%d,", complaints[i].id);
            writeText(f, complaints[i].title);        fputc(',', f);
            writeText(f, complaints[i].description);  fputc(',', f);
            fprintf(f, "%d,%d,%d,", complaints[i].category, complaints[i].priority, complaints[i].status);
            writeText(f, complaints[i].userEmail);    fputc(',', f);
            writeText(f, complaints[i].staffEmail);   fputc(',', f);
            fprintf(f, "%d,%d,", complaints[i].anonymous, complaints[i].rating);
            writeText(f, complaints[i].feedback);     fputc(',', f);
            writeText(f, complaints[i].remark);       fputc(',', f);
            fprintf(f, "%lld,%d,%d,", (long long)complaints[i].createdAt,
                    complaints[i].meToo, complaints[i].escalated);

            // voters: 100 ta 0/1 likhi. Jemon 0100...  mane 1 number user vote dise
            for (int k = 0; k < MAX; k++)
                fputc(complaints[i].voters[k] == 1 ? '1' : '0', f);
            fputc('\n', f);
        }
        fclose(f);
    }

    // ---- notices.csv ----
    f = fopen("notices.csv", "w");
    if (f != NULL) {
        fprintf(f, "email,message,seen\n");
        for (int i = 0; i < totalNotices; i++) {
            writeText(f, notices[i].email);  fputc(',', f);
            writeText(f, notices[i].msg);    fputc(',', f);
            fprintf(f, "%d\n", notices[i].seen);
        }
        fclose(f);
    }
}

void loadAll() {
    FILE *f;
    char line[2000];
    char field[20][256];     // ekta line er field gulo ekhane thake

    // ---- users.csv ----
    f = fopen("users.csv", "r");
    if (f != NULL) {
        fgets(line, sizeof(line), f);                 // prothom line (heading) skip
        while (fgets(line, sizeof(line), f) != NULL && totalUsers < MAX) {
            line[strcspn(line, "\r\n")] = '\0';       // line er sheshe \n thakle muche felo
            if (splitLine(line, field, 9) < 9)
                continue;

            struct User *u = &users[totalUsers];
            strcpy(u->name, field[0]);
            strcpy(u->email, field[1]);
            strcpy(u->password, field[2]);
            strcpy(u->role, field[3]);
            u->status = atoi(field[4]);
            strcpy(u->security_answer, field[5]);
            u->reset_count = atoi(field[6]);
            u->failed_attempts = atoi(field[7]);
            u->lock_until = (time_t)atoll(field[8]);
            totalUsers++;
        }
        fclose(f);
    }

    // ---- complaints.csv ----
    f = fopen("complaints.csv", "r");
    if (f != NULL) {
        fgets(line, sizeof(line), f);
        while (fgets(line, sizeof(line), f) != NULL && totalComplaints < MAX_COMPLAINTS) {
            line[strcspn(line, "\r\n")] = '\0';
            if (splitLine(line, field, 16) < 16)
                continue;

            struct Complaint *c = &complaints[totalComplaints];
            c->id = atoi(field[0]);
            strcpy(c->title, field[1]);
            strcpy(c->description, field[2]);
            c->category = atoi(field[3]);
            c->priority = atoi(field[4]);
            c->status = atoi(field[5]);
            strcpy(c->userEmail, field[6]);
            strcpy(c->staffEmail, field[7]);
            c->anonymous = atoi(field[8]);
            c->rating = atoi(field[9]);
            strcpy(c->feedback, field[10]);
            strcpy(c->remark, field[11]);
            c->createdAt = (time_t)atoll(field[12]);
            c->meToo = atoi(field[13]);
            c->escalated = atoi(field[14]);

            for (int k = 0; k < MAX; k++)
                c->voters[k] = (field[15][k] == '1');

            if (c->id >= nextComplaintId)
                nextComplaintId = c->id + 1;     // notun ID jate ager ID er sathe na mile
            totalComplaints++;
        }
        fclose(f);
    }

    // ---- notices.csv ----
    f = fopen("notices.csv", "r");
    if (f != NULL) {
        fgets(line, sizeof(line), f);
        while (fgets(line, sizeof(line), f) != NULL && totalNotices < MAX_NOTICES) {
            line[strcspn(line, "\r\n")] = '\0';
            if (splitLine(line, field, 3) < 3)
                continue;

            strcpy(notices[totalNotices].email, field[0]);
            strcpy(notices[totalNotices].msg, field[1]);
            notices[totalNotices].seen = atoi(field[2]);
            totalNotices++;
        }
        fclose(f);
    }
}

/* Common helper functions */
int getNumber() {
    int n, c;
    if (scanf("%d", &n) != 1) {
        c = getchar();
        while (c != '\n' && c != EOF)
            c = getchar();
        if (c == EOF) {
            saveAll();
            exit(0);
        }
        return -1;
    }
    return n;
}

int findUser(char email[]) {
    for (int i = 0; i < totalUsers; i++) {
        if (strcmp(users[i].email, email) == 0)
            return i;
    }
    return -1;
}

int findComplaint(int id) {
    for (int i = 0; i < totalComplaints; i++) {
        if (complaints[i].id == id)
            return i;
    }
    return -1;
}

int askComplaint() {
    printf(BLUE"Enter Complaint ID: "RESET);
    int id = getNumber();
    int i = findComplaint(id);
    if (i == -1)
        printf(RED"Complaint Not Found!\n"RESET);
    return i;
}

int isMyComplaint(int i, int u) {
    return strcmp(complaints[i].userEmail, users[u].email) == 0;
}

int isAssignedToMe(int i, int s) {
    return strcmp(complaints[i].staffEmail, users[s].email) == 0;
}

void removeComplaint(int index) {
    for (int j = index; j < totalComplaints - 1; j++)
        complaints[j] = complaints[j + 1];
    totalComplaints--;
}

void addNotification(char email[], char msg[]) {
    if (totalNotices >= MAX_NOTICES)
        return;
    strcpy(notices[totalNotices].email, email);
    strcpy(notices[totalNotices].msg, msg);
    notices[totalNotices].seen = 0;
    totalNotices++;
}

void notifyRole(char role[], char msg[]) {
    for (int i = 0; i < totalUsers; i++) {
        if (users[i].status == 1 && strcmp(users[i].role, role) == 0)
            addNotification(users[i].email, msg);
    }
}

void showNotifications(char email[]) {
    int found = 0;
    printf(BLUE"\n--- NOTIFICATIONS ---\n"RESET );
    for (int i = 0; i < totalNotices; i++) {
        if (strcmp(notices[i].email, email) == 0) {
            found = 1;
            if (notices[i].seen == 0)
                printf(GREEN"[NEW] %s\n"RESET, notices[i].msg);
            else
                printf("      %s\n", notices[i].msg);
            notices[i].seen = 1;
        }
    }
    if (found == 0)
        printf(RED"No Notifications!\n"RESET);
}

void printComplaint(int i, int hideName) {
    printf("\n------------------------------\n");
    printf("ID          : %d\n", complaints[i].id);
    printf("Title       : %s\n", complaints[i].title);
    printf("Description : %s\n", complaints[i].description);
    printf("Category    : %s\n", categoryText[complaints[i].category]);
    printf("Priority    : %s\n", priorityText[complaints[i].priority]);
    printf("Status      : %s\n", statusText[complaints[i].status]);

    if (complaints[i].anonymous == 1 && hideName == 1)
        printf("From        : Anonymous\n");
    else
        printf("From        : %s\n", complaints[i].userEmail);

    if (strlen(complaints[i].staffEmail) > 0)
        printf("Assigned To : %s\n", complaints[i].staffEmail);
    else
        printf("Assigned To : Not assigned yet\n");

    if (complaints[i].escalated == 1)
        printf(MAGENTA"*** ESCALATED TO MANAGER ***\n"RESET);
    if (complaints[i].meToo > 0)
        printf("Me Too Votes: %d\n", complaints[i].meToo);
    if (strlen(complaints[i].remark) > 0)
        printf("Remark      : %s\n", complaints[i].remark);
    if (complaints[i].rating > 0)
        printf("Rating      : %d/5 (%s)\n", complaints[i].rating, complaints[i].feedback);
}

int staffWorkload(char staffEmail[]) {
    int count = 0;
    for (int i = 0; i < totalComplaints; i++) {
        if (strcmp(complaints[i].staffEmail, staffEmail) == 0 &&
            (complaints[i].status == 1 || complaints[i].status == 2))
            count++;
    }
    return count;
}

int staffResolved(char staffEmail[]) {
    int count = 0;
    for (int i = 0; i < totalComplaints; i++) {
        if (strcmp(complaints[i].staffEmail, staffEmail) == 0 &&
            (complaints[i].status == 3 || complaints[i].status == 4))
            count++;
    }
    return count;
}

float staffAvgRating(char staffEmail[]) {
    int sum = 0, n = 0;
    for (int i = 0; i < totalComplaints; i++) {
        if (strcmp(complaints[i].staffEmail, staffEmail) == 0 && complaints[i].rating > 0) {
            sum = sum + complaints[i].rating;
            n++;
        }
    }
    if (n == 0)
        return 0;
    return (float)sum / n;
}
