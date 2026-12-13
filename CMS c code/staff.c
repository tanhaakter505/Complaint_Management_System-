#include "common.h"

void staffAssignedList(int s) {
    int found = 0;
    printf(BLUE"\n--- MY ASSIGNED COMPLAINTS ---\n"RESET);
    for (int i = 0; i < totalComplaints; i++) {
        if (isAssignedToMe(i, s) && (complaints[i].status == 1 || complaints[i].status == 2)) {
            printComplaint(i, 1);
            found = 1;
        }
    }
    if (found == 0)
        printf(RED"No active work!\n"RESET);
}

void startWork(int s) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isAssignedToMe(i, s)) {
        printf(RED"This complaint is not assigned to you!\n"RESET);
        return;
    }
    if (complaints[i].status != 1) {
        printf(RED"Only Assigned complaint can be started!\n"RESET);
        return;
    }

    complaints[i].status = 2;

    char msg[200];
    sprintf(msg, "Work started on your complaint %d.", complaints[i].id);
    addNotification(complaints[i].userEmail, msg);
    printf("Status changed to In Progress!\n");
}

void resolveComplaint(int s) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isAssignedToMe(i, s)) {
        printf(RED"This complaint is not assigned to you!\n"RESET);
        return;
    }
    if (complaints[i].status != 1 && complaints[i].status != 2) {
        printf(RED"This complaint is not active!\n"RESET);
        return;
    }

    printf(BLUE"Resolution Remark: "RESET);
    scanf(" %99[^\n]", complaints[i].remark);

    complaints[i].status = 3;
    complaints[i].escalated = 0;

    char msg[200];
    sprintf(msg, "Your complaint %d is RESOLVED. Please give a rating.", complaints[i].id);
    addNotification(complaints[i].userEmail, msg);
    printf("Complaint Resolved!\n");
}

void addRemark(int s) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isAssignedToMe(i, s)) {
        printf(RED"This complaint is not assigned to you!\n"RESET);
        return;
    }

    printf(BLUE"Write Reply For User: "RESET);
    scanf(" %99[^\n]", complaints[i].remark);

    char msg[200];
    sprintf(msg, "New reply on your complaint %d.", complaints[i].id);
    addNotification(complaints[i].userEmail, msg);
    printf("Reply Saved!\n");
}

void urgentFirst(int s) {
    int found = 0;
    printf(BLUE"\n--- URGENT FIRST LIST ---\n"RESET);
    for (int p = 3; p >= 1; p--) {          // 3 (High) theke 1 (Low)
        for (int i = 0; i < totalComplaints; i++) {
            if (isAssignedToMe(i, s) && complaints[i].priority == p &&
                (complaints[i].status == 1 || complaints[i].status == 2)) {
                printComplaint(i, 1);
                found = 1;
            }
        }
    }
    if (found == 0)
        printf(RED"No active work!\n"RESET);
}

void escalateToManager(int s) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isAssignedToMe(i, s)) {
        printf(RED"This complaint is not assigned to you!\n"RESET);
        return;
    }
    if (complaints[i].status != 1 && complaints[i].status != 2) {
        printf(RED"This complaint is not active!\n"RESET);
        return;
    }

    complaints[i].escalated = 1;

    char msg[200];
    sprintf(msg, "Staff %s needs help on complaint %d.", users[s].name, complaints[i].id);
    notifyRole("Department Manager", msg);
    printf("Escalated To Manager!\n");
}

void staffPerformance(int s) {
    printf("\n--- MY PERFORMANCE ---\n");
    printf("Active Work    : %d\n", staffWorkload(users[s].email));
    printf("Resolved Total : %d\n", staffResolved(users[s].email));
    printf("Average Rating : %.1f / 5\n", staffAvgRating(users[s].email));
}

void staffSearch(int s) {
    int i = askComplaint();
    if (i == -1) return;

    if (!isAssignedToMe(i, s)) {
        printf(RED"This complaint is not assigned to you!\n"RESET);
        return;
    }
    printComplaint(i, 1);
}

void workHistory(int s) {
    int found = 0;
    printf(BLUE"\n--- MY WORK HISTORY ---\n"RESET);
    for (int i = 0; i < totalComplaints; i++) {
        if (isAssignedToMe(i, s) && (complaints[i].status == 3 || complaints[i].status == 4)) {
            printComplaint(i, 1);
            found = 1;
        }
    }
    if (found == 0)
        printf(RED"No finished work yet!\n"RESET);
}

void staffDashboard(int s) {
    int choice;

    while (1) {
        printf("\n===== STAFF DASHBOARD (%s) =====\n", users[s].name);
        printf("1.  My Assigned Complaints\n");
        printf("2.  Start Work\n");
        printf("3.  Resolve Complaint\n");
        printf("4.  Reply To User\n");
        printf("5.  Urgent First List\n");
        printf("6.  Escalate To Manager\n");
        printf("7.  My Performance\n");
        printf("8.  Search Complaint By ID\n");
        printf("9.  Work History\n");
        printf("10. Notifications\n");
        printf("11. Change Password\n");
        printf("12. Logout\n");
        printf("Enter Choice: ");
        choice = getNumber();

        switch (choice) {
            case 1:  staffAssignedList(s); break;
            case 2:  startWork(s); break;
            case 3:  resolveComplaint(s); break;
            case 4:  addRemark(s); break;
            case 5:  urgentFirst(s); break;
            case 6:  escalateToManager(s); break;
            case 7:  staffPerformance(s); break;
            case 8:  staffSearch(s); break;
            case 9:  workHistory(s); break;
            case 10: showNotifications(users[s].email); break;
            case 11: changePassword(s); break;
            case 12: saveAll(); return;
            default: printf("Invalid Choice!\n");
        }
        saveAll();
    }
}
