#include "common.h"

void unassignedList() {
    int found = 0;
    printf("\n--- UNASSIGNED COMPLAINTS ---\n");
    for (int i = 0; i < totalComplaints; i++) {
        if (complaints[i].status == 0) {
            printComplaint(i, 0);
            found = 1;
        }
    }
    if (found == 0)
        printf(RED"No unassigned complaints!\n"RESET);
}

int showStaffList() {
    int count = 0;
    printf("\n--- SUPPORT STAFF LIST ---\n");
    for (int i = 0; i < totalUsers; i++) {
        if (users[i].status == 1 && strcmp(users[i].role, "Support Staff") == 0) {
            printf("[%d] %s (%s) - Active Work: %d\n",
                   i, users[i].name, users[i].email, staffWorkload(users[i].email));
            count++;
        }
    }
    if (count == 0)
        printf(RED"No approved staff available!\n"RESET);
    return count;
}

void assignComplaint() {
    int i = askComplaint();
    if (i == -1) return;

    if (complaints[i].status > 2) {
        printf("This complaint is already finished!\n");
        return;
    }
    if (showStaffList() == 0) return;

    printf("Enter Staff Number: ");
    int s = getNumber();

    if (s < 0 || s >= totalUsers || users[s].status != 1 ||
        strcmp(users[s].role, "Support Staff") != 0) {
        printf("Invalid Staff Number!\n");
        return;
    }

    strcpy(complaints[i].staffEmail, users[s].email);
    complaints[i].status = 1;
    complaints[i].escalated = 0;

    char msg[200];
    sprintf(msg, "New complaint %d assigned to you.", complaints[i].id);
    addNotification(users[s].email, msg);
    sprintf(msg, "Your complaint %d is assigned to a staff.", complaints[i].id);
    addNotification(complaints[i].userEmail, msg);

    printf("Complaint Assigned To %s!\n", users[s].name);
}

void autoAssign() {
    int assigned = 0;
    char msg[200];

    for (int i = 0; i < totalComplaints; i++) {
        if (complaints[i].status != 0)
            continue;                       // Pending na hole skip

        // shobcheye kom kaj ache emon staff khuji
        int best = -1;
        int bestLoad = 0;
        for (int s = 0; s < totalUsers; s++) {
            if (users[s].status == 1 && strcmp(users[s].role, "Support Staff") == 0) {
                int load = staffWorkload(users[s].email);
                if (best == -1 || load < bestLoad) {
                    best = s;
                    bestLoad = load;
                }
            }
        }

        if (best == -1) {
            printf(RED"No approved staff available!\n"RESET);
            return;
        }

        strcpy(complaints[i].staffEmail, users[best].email);
        complaints[i].status = 1;
        sprintf(msg, "New complaint %d assigned to you (auto).", complaints[i].id);
        addNotification(users[best].email, msg);
        printf("Complaint %d -> %s\n", complaints[i].id, users[best].name);
        assigned++;
    }

    if (assigned == 0)
        printf(RED"No pending complaints to assign!\n"RESET);
    else
        printf(GREEN"%d complaint(s) assigned automatically!\n"RESET, assigned);
}

void escalatedList() {
    int found = 0;
    printf("\n--- ESCALATED COMPLAINTS ---\n");
    for (int i = 0; i < totalComplaints; i++) {
        if (complaints[i].escalated == 1 && complaints[i].status <= 2) {
            printComplaint(i, 0);
            found = 1;
        }
    }
    if (found == 0)
        printf(RED"No escalated complaints!\n"RESET);
}

void changePriority() {
    int i = askComplaint();
    if (i == -1) return;

    printf("New Priority (1.Low 2.Medium 3.High): ");
    int p = getNumber();

    if (p < 1 || p > 3) {
        printf("Invalid Priority!\n");
        return;
    }
    complaints[i].priority = p;
    printf("Priority Changed To %s!\n", priorityText[p]);
}

void overdueList() {
    int found = 0;

    printf("\n--- OVERDUE COMPLAINTS (older than %d seconds) ---\n", OVERDUE_SECONDS);
    for (int i = 0; i < totalComplaints; i++) {
        int age = (int)difftime(time(NULL), complaints[i].createdAt);
        if (complaints[i].status <= 2 && age > OVERDUE_SECONDS) {
            printComplaint(i, 0);
            printf("Waiting For : %d seconds\n", age);
            found = 1;
        }
    }
    if (found == 0)
        printf(RED"No overdue complaints. Good job!\n"RESET);
}

void closeComplaint() {
    int i = askComplaint();
    if (i == -1) return;

    if (complaints[i].status != 3) {
        printf(RED"Only Resolved complaint can be closed!\n"RESET);
        return;
    }

    complaints[i].status = 4;

    char msg[200];
    sprintf(msg, "Your complaint %d is now CLOSED.", complaints[i].id);
    addNotification(complaints[i].userEmail, msg);
    printf("Complaint Closed!\n");
}

void rejectComplaint() {
    int i = askComplaint();
    if (i == -1) return;

    if (complaints[i].status != 0) {
        printf(RED"Only Pending complaint can be rejected!\n"RESET);
        return;
    }

    printf("Reason For Rejection: ");
    scanf(" %99[^\n]", complaints[i].remark);
    complaints[i].status = 5;

    char msg[200];
    sprintf(msg, "Your complaint %d was REJECTED. Reason: %s", complaints[i].id, complaints[i].remark);
    addNotification(complaints[i].userEmail, msg);
    printf("Complaint Rejected!\n");
}

void staffLeaderboard() {
    int ids[MAX];      // staff er index
    int score[MAX];    // koyta resolve korse
    int n = 0;

    for (int i = 0; i < totalUsers; i++) {
        if (users[i].status == 1 && strcmp(users[i].role, "Support Staff") == 0) { 
            ids[n] = i;
            score[n] = staffResolved(users[i].email);
            n++;
        }
    }

    if (n == 0) {
        printf(RED"No approved staff available!\n"RESET);
        return;
    }

    // Bubble sort - beshi score age
    for (int a = 0; a < n - 1; a++) {
        for (int b = 0; b < n - 1 - a; b++) {
            if (score[b] < score[b + 1]) {
                int temp = score[b];
                score[b] = score[b + 1];
                score[b + 1] = temp;

                temp = ids[b];
                ids[b] = ids[b + 1];
                ids[b + 1] = temp;
            }
        }
    }

    printf(BLUE"\n--- STAFF LEADERBOARD ---\n"RESET);
    for (int k = 0; k < n; k++) {
        printf("#%d %-10s Resolved: %d | Avg Rating: %.1f\n",
               k + 1, users[ids[k]].name, score[k], staffAvgRating(users[ids[k]].email));
    }
}

void categoryReport() {
    printf(BLUE"\n--- CATEGORY REPORT ---\n"RESET);
    for (int k = 0; k < 5; k++) {
        int count = 0;
        for (int i = 0; i < totalComplaints; i++) {
            if (complaints[i].category == k)
                count++;
        }
        printf("%-10s : ", categoryText[k]);
        for (int j = 0; j < count; j++)
            printf("*");
        printf(" (%d)\n", count);
    }
}

void satisfactionReport() {
    int count[6] = {0, 0, 0, 0, 0, 0};
    int sum = 0, n = 0;

    for (int i = 0; i < totalComplaints; i++) {
        if (complaints[i].rating > 0) {
            count[complaints[i].rating]++;
            sum = sum + complaints[i].rating;
            n++;
        }
    }

    printf(BLUE"\n--- SATISFACTION REPORT ---\n"RESET);
    if (n == 0) {
        printf(RED"No ratings yet!\n"RESET);
        return;
    }
    for (int r = 5; r >= 1; r--)
        printf("%d star : %d\n", r, count[r]);
    printf("Average Rating : %.1f / 5\n", (float)sum / n);
}

void noticeToStaff() {
    char text[100];
    char msg[200];

    printf(BLUE"Write Notice For Staff: "RESET);
    scanf(" %99[^\n]", text);

    sprintf(msg, "MANAGER NOTICE: %s", text);
    notifyRole("Support Staff", msg);
    printf(GREEN"Notice Sent To All Staff!\n"RESET);
}

void managerDashboard(int m) {
    int choice;

    while (1) {
        printf(MAGENTA"\n===== MANAGER DASHBOARD (%s) =====\n"RESET, users[m].name);
        printf("1.  Unassigned Complaints\n");
        printf("2.  Assign To Staff\n");
        printf("3.  Auto Assign (Least Busy Staff)\n");
        printf("4.  Escalated Complaints\n");
        printf("5.  Change Priority\n");
        printf("6.  Overdue Alert\n");
        printf("7.  Close Complaint\n");
        printf("8.  Reject Complaint\n");
        printf("9.  Staff Leaderboard\n");
        printf("10. Category Report\n");
        printf("11. Satisfaction Report\n");
        printf("12. Send Notice To Staff\n");
        printf("13. Notifications\n");
        printf("14. Logout\n");
        printf(BLUE"Enter Choice: "RESET);
        choice = getNumber();

        switch (choice) {
            case 1:  unassignedList(); break;
            case 2:  assignComplaint(); break;
            case 3:  autoAssign(); break;
            case 4:  escalatedList(); break;
            case 5:  changePriority(); break;
            case 6:  overdueList(); break;
            case 7:  closeComplaint(); break;
            case 8:  rejectComplaint(); break;
            case 9:  staffLeaderboard(); break;
            case 10: categoryReport(); break;
            case 11: satisfactionReport(); break;
            case 12: noticeToStaff(); break;
            case 13: showNotifications(users[m].email); break;
            case 14: saveAll(); return;
            default: printf("Invalid Choice!\n");
        }
        saveAll();
    }
}
