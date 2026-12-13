#include "common.h"

void submitComplaint(int u) {
    if (totalComplaints >= MAX_COMPLAINTS) {
        printf("Complaint limit reached!\n");
        return;
    }

    struct Complaint c;

    printf(GREEN"\n--- SUBMIT COMPLAINT ---\n");

    printf(GREEN"Enter Title: "RESET);
    scanf(" %49[^\n]", c.title);

    printf(BLUE"Enter Description: "RESET);
    scanf(" %99[^\n]", c.description);

    printf(YELLOW"Category: 1.Technical 2.Billing 3.Service 4.Facility 5.Other\n"RESET);
    printf(BLUE"Choose: "RESET);
    int cat = getNumber();
    if (cat < 1 || cat > 5)
        cat = 5;                  // vul dile "Other"
    c.category = cat - 1;

    printf(YELLOW"Priority (1.Low 2.Medium 3.High): "RESET);
    c.priority = getNumber();
    if (c.priority < 1 || c.priority > 3)
        c.priority = 2;           // vul dile Medium

    printf(BLUE"Submit Anonymously? (1.Yes 0.No): "RESET);
    int a = getNumber();
    if (a == 1)
        c.anonymous = 1;
    else
        c.anonymous = 0;

    c.id = nextComplaintId;
    nextComplaintId++;
    strcpy(c.userEmail, users[u].email);
    strcpy(c.staffEmail, "");
    strcpy(c.remark, "");
    strcpy(c.feedback, "");
    c.status = 0;
    c.rating = 0;
    c.meToo = 0;
    c.escalated = 0;
    c.createdAt = time(NULL);
    for (int k = 0; k < MAX; k++)
        c.voters[k] = 0;

    complaints[totalComplaints] = c;
    totalComplaints++;

    printf(GREEN"Complaint Submitted! Your Complaint ID: %d\n"RESET, c.id);
}

void myComplaints(int u) {
    int found = 0;
    printf(BLUE"\n--- MY COMPLAINTS ---\n"RESET);
    for (int i = 0; i < totalComplaints; i++) {
        if (isMyComplaint(i, u)) {
            printComplaint(i, 0);
            found = 1;
        }
    }
    if (found == 0)
        printf(RED"You have no complaints!\n"RESET);
}

void trackComplaint(int u) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isMyComplaint(i, u)) {
        printf(RED"This is not your complaint!\n"RESET);
        return;
    }

    int s = complaints[i].status;

    printf("\nTimeline of Complaint %d\n", complaints[i].id);
    printf("[X] 1. Submitted\n");

    if (s == 5) {
        printf("[X] 2. Rejected -> %s\n", complaints[i].remark);
        return;
    }

    if (s >= 1) printf("[X]"); else printf("[ ]");
    printf(" 2. Assigned to Staff\n");

    if (s >= 2) printf("[X]"); else printf("[ ]");
    printf(" 3. In Progress\n");

    if (s >= 3) printf("[X]"); else printf("[ ]");
    printf(" 4. Resolved\n");

    if (s >= 4) printf("[X]"); else printf("[ ]");
    printf(" 5. Closed\n");
}

void editComplaint(int u) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isMyComplaint(i, u)) {
        printf(RED"This is not your complaint!\n"RESET);
        return;
    }
    if (complaints[i].status != 0) {
        printf(RED"Only Pending complaint can be edited!\n"RESET);
        return;
    }

    printf(BLUE"New Title: "RESET);
    scanf(" %49[^\n]", complaints[i].title);
    printf(BLUE"New Description: "RESET);
    scanf(" %99[^\n]", complaints[i].description);
    printf(GREEN"Complaint Updated!\n"RESET);
}

void cancelComplaint(int u) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isMyComplaint(i, u)) {
        printf(RED"This is not your complaint!\n"RESET);
        return;
    }
    if (complaints[i].status != 0) {
        printf(RED"Only Pending complaint can be cancelled!\n"RESET);
        return;
    }

    removeComplaint(i);
    printf(GREEN"Complaint Cancelled!\n"RESET);
}

void rateComplaint(int u) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isMyComplaint(i, u)) {
        printf(RED"This is not your complaint!\n"RESET);
        return;
    }
    if (complaints[i].status != 3 && complaints[i].status != 4) {
        printf(RED"You can rate only Resolved or Closed complaint!\n"RESET);
        return;
    }
    if (complaints[i].rating > 0) {
        printf(RED"You already rated this complaint!\n"RESET);
        return;
    }

    printf(BLUE"Rating (1 to 5): "RESET);
    int r = getNumber();
    if (r < 1 || r > 5) {
        printf(RED"Invalid Rating!\n"RESET);
        return;
    }

    printf(BLUE"Feedback: "RESET);
    scanf(" %49[^\n]", complaints[i].feedback);
    complaints[i].rating = r;
    printf(GREEN"Thank You For Your Feedback!\n"RESET);
}

void reopenComplaint(int u) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isMyComplaint(i, u)) {
        printf(RED"This is not your complaint!\n"RESET);
        return;
    }
    if (complaints[i].status != 3 && complaints[i].status != 4) {
        printf(RED"Only Resolved or Closed complaint can be reopened!\n"RESET);
        return;
    }

    complaints[i].rating = 0;
    strcpy(complaints[i].feedback, "");

    if (strlen(complaints[i].staffEmail) > 0) {
        complaints[i].status = 1;   // ager staff er kache abar jabe
        char msg[200];
        sprintf(msg, "Complaint %d was REOPENED by the user.", complaints[i].id);
        addNotification(complaints[i].staffEmail, msg);
    }
    else {
        complaints[i].status = 0;
    }

    printf(GREEN"Complaint Reopened!\n"RESET);
}

void meTooVote(int u) {
    int found = 0;

    printf(BLUE"\n--- PUBLIC COMPLAINTS ---\n"RESET);
    for (int i = 0; i < totalComplaints; i++) {
        if (complaints[i].anonymous == 0 && complaints[i].status <= 2 && !isMyComplaint(i, u)) {
            printComplaint(i, 1);
            found = 1;
        }
    }
    if (found == 0) {
        printf(RED"No public complaints!\n"RESET);
        return;
    }

    int i = askComplaint();
    if (i == -1) return;

    if (complaints[i].anonymous == 1 || complaints[i].status > 2 || isMyComplaint(i, u)) {
        printf(RED"You can not vote for this complaint!\n"RESET);
        return;
    }
    if (complaints[i].voters[u] == 1) {
        printf(RED"You already voted!\n"RESET);
        return;
    }

    complaints[i].voters[u] = 1;
    complaints[i].meToo++;
    printf(GREEN"Vote Added! Total Votes: %d\n"RESET, complaints[i].meToo);

    // 3 ta vote hole priority barbe
    if (complaints[i].meToo % 3 == 0 && complaints[i].priority < 3) {
        complaints[i].priority++;
        printf(GREEN"Priority increased to %s!\n"RESET, priorityText[complaints[i].priority]);
    }
}

void sendReminder(int u) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isMyComplaint(i, u)) {
        printf(RED"This is not your complaint!\n"RESET);
        return;
    }
    if (complaints[i].status > 2) {
        printf(RED"This complaint is already finished!\n"RESET);
        return;
    }

    int age = (int)difftime(time(NULL), complaints[i].createdAt);   // koy second hoyese

    if (age < OVERDUE_SECONDS) {
        printf(RED"Not overdue yet. Wait %d more seconds.\n"RESET, OVERDUE_SECONDS - age);
        return;
    }


    complaints[i].escalated = 1;
    char msg[200];
    sprintf(msg, "REMINDER: Complaint %d (%s) is overdue!", complaints[i].id, complaints[i].title);
    notifyRole("Department Manager", msg);
    printf(GREEN"Reminder sent to the Manager!\n"RESET);
}

void userStats(int u) {
    int total = 0;
    int count[6] = {0, 0, 0, 0, 0, 0};

    for (int i = 0; i < totalComplaints; i++) {
        if (isMyComplaint(i, u)) {
            total++;
            count[complaints[i].status]++;
        }
    }

    printf(BLUE"\n--- MY STATISTICS ---\n"RESET);
    printf(YELLOW"Total Complaints : %d\n"RESET, total);
    for (int s = 0; s < 6; s++)
        printf("%-12s     : %d\n", statusText[s], count[s]);
}

void userDashboard(int u) {
    int choice;

    while (1) {
        printf(BLUE"\n===== USER DASHBOARD (%s) =====\n"RESET, users[u].name);
        printf("1.  Submit Complaint\n");
        printf("2.  My Complaints\n");
        printf("3.  Track Complaint\n");
        printf("4.  Edit Complaint\n");
        printf("5.  Cancel Complaint\n");
        printf("6.  Rate & Feedback\n");
        printf("7.  Reopen Complaint\n");
        printf("8.  Me Too (Support Others)\n");
        printf("9.  Send Reminder\n");
        printf("10. My Statistics\n");
        printf("11. Notifications\n");
        printf("12. Change Password\n");
        printf("13. Logout\n");
        printf(BLUE"Enter Choice: "RESET);
        choice = getNumber();

        switch (choice) {
            case 1:  submitComplaint(u); break;
            case 2:  myComplaints(u); break;
            case 3:  trackComplaint(u); break;
            case 4:  editComplaint(u); break;
            case 5:  cancelComplaint(u); break;
            case 6:  rateComplaint(u); break;
            case 7:  reopenComplaint(u); break;
            case 8:  meTooVote(u); break;
            case 9:  sendReminder(u); break;
            case 10: userStats(u); break;
            case 11: showNotifications(users[u].email); break;
            case 12: changePassword(u); break;
            case 13: saveAll(); return;
            default: printf(RED"Invalid Choice!\n"RESET);
        }
        saveAll();   // prottek kaj er por CSV te save
    }
}
