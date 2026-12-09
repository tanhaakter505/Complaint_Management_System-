#include "common.h"

void adminApproval() {

    printf(BLUE"\n--- PENDING REGISTRATIONS ---\n"RESET);
    printf(BLUE"----------------------\n"RESET);

    int found = 0;

    for (int i = 0; i < totalUsers; i++) {

        if (users[i].status == 0) {

            found = 1;

            printf(BLUE"\nName: %s\n"RESET, users[i].name);
            printf(BLUE"Email: %s\n"RESET, users[i].email);
            printf(BLUE"Role: %s\n"RESET, users[i].role);

            printf(GREEN"1. Approve\n"RESET);
            printf(RED"2. Reject\n"RESET);

            printf(BLUE"Enter Choice: "RESET);
            int choice = getNumber();

            if (choice == 1) {
                users[i].status = 1;
                printf(GREEN"User Approved!\n"RESET);
            }
            else if (choice == 2) {

                users[i].status = 2;
                printf(BLUE"User Rejected!\n"RESET);
            }
            else {
                printf(RED"Invalid Choice!\n"RESET);
            }
        }
    }

    if (found == 0)
        printf(YELLOW"No Pending Registrations!\n"RESET);
}

void viewResetHistory() {

    int found = 0;

    printf(MAGENTA"\n===== PASSWORD RESET HISTORY =====\n"RESET);

    for (int i = 0; i < totalUsers; i++) {

        if (users[i].reset_count > 0) {

            found = 1;

            printf(BLUE"\nName: %s\n"RESET, users[i].name);
            printf(BLUE"Email: %s\n"RESET, users[i].email);
            printf(BLUE"Total Reset: %d\n"RESET, users[i].reset_count);
        }
    }

    if (found == 0) {
        printf(RED"No Password Reset History!\n"RESET);
    }
}

void viewAllUsers() {
    printf(BLUE"\n--- ALL USERS ---\n"RESET);
    if (totalUsers == 0) {
        printf(RED"No users yet!\n"RESET);
        return;
    }
    for (int i = 0; i < totalUsers; i++) {
        printf("%d. %-10s %-25s %-20s %s\n",
               i + 1, users[i].name, users[i].email, users[i].role, userStatusText[users[i].status]);
    }
}

void blockUnblockUser() {
    char email[100];

    printf(BLUE"Enter User Gmail: "RESET);
    scanf("%99s", email);

    int i = findUser(email);
    if (i == -1) {
        printf(RED"Gmail Not Found!\n"RESET);
        return;
    }

    if (users[i].status == 1) {
        users[i].status = 3;
        printf(RED"User Blocked!\n"RESET);
    }
    else if (users[i].status == 3) {
        users[i].status = 1;
        printf(GREEN"User Unblocked!\n"RESET);
    }
    else {
        printf(CYAN "Only Approved or Blocked user can be changed!\n"RESET);
    }
}

void unlockAccount() {
    char email[100];

    printf(BLUE"Enter User Gmail: "RESET);
    scanf("%99s", email);

    int i = findUser(email);
    if (i == -1) {
        printf(RED"Gmail Not Found!\n"RESET);
        return;
    }

    users[i].failed_attempts = 0;
    users[i].lock_until = 0;
    printf(GREEN"Account Unlocked!\n"RESET);
}

void systemStats() {
    int userCount = 0, staffCount = 0, managerCount = 0;
    int pending = 0, blocked = 0;
    int cs[6] = {0, 0, 0, 0, 0, 0};

    for (int i = 0; i < totalUsers; i++) {
        if (users[i].status == 0) pending++;
        if (users[i].status == 3) blocked++;
        if (users[i].status == 1) {
            if (strcmp(users[i].role, "User") == 0) userCount++;
            else if (strcmp(users[i].role, "Support Staff") == 0) staffCount++;
            else managerCount++;
        }
    }

    for (int i = 0; i < totalComplaints; i++)
        cs[complaints[i].status]++;

    printf(BLUE"\n--- SYSTEM STATISTICS ---\n"RESET);
    printf("Users: %d | Staff: %d | Managers: %d\n", userCount, staffCount, managerCount);
    printf("Pending Registrations: %d | Blocked Users: %d\n", pending, blocked);
    printf("Total Complaints: %d\n", totalComplaints);
    for (int s = 0; s < 6; s++)
        printf("  %-12s: %d\n", statusText[s], cs[s]);
}

void viewAllComplaints() {
    printf("\n--- ALL COMPLAINTS ---\n");
    if (totalComplaints == 0) {
        printf(RED"No complaints yet!\n"RESET);
        return;
    }
    for (int i = 0; i < totalComplaints; i++)
        printComplaint(i, 0);
}

void deleteComplaint() {
    int i = askComplaint();
    if (i == -1) return;

    removeComplaint(i);
    printf(GREEN"Complaint Deleted!\n"RESET);
}

void broadcastNotice() {
    char text[100];
    char msg[200];

    printf(BLUE"Write Notice For Everyone: "RESET);
    scanf(" %99[^\n]", text);

    sprintf(msg, "ADMIN NOTICE: %s", text);

    for (int i = 0; i < totalUsers; i++) {
        if (users[i].status == 1)
            addNotification(users[i].email, msg);
    }
    printf(GREEN"Notice Sent To All Users!\n"RESET);
}

void searchUser() {
    char key[50];
    int found = 0;

    printf(BLUE"Enter Name or Email To Search: "RESET);
    scanf("%49s", key);

    for (int i = 0; i < totalUsers; i++) {
        if (strstr(users[i].name, key) != NULL || strstr(users[i].email, key) != NULL) {
            printf("%-10s %-25s %-20s %s\n",
                   users[i].name, users[i].email, users[i].role, userStatusText[users[i].status]);
            found = 1;
        }
    }
    if (found == 0)
        printf(RED"No user found!\n"RESET);
}

void adminDashboard() {

    int choice;

    while (1) {

        printf(MAGENTA"\n===== ADMIN DASHBOARD =====\n"RESET);
        printf("1.  Registration Approval\n");
        printf("2.  Password Reset History\n");
        printf("3.  View All Users\n");
        printf("4.  Block / Unblock User\n");
        printf("5.  Unlock Account\n");
        printf("6.  System Statistics\n");
        printf("7.  View All Complaints\n");
        printf("8.  Delete Complaint\n");
        printf("9.  Broadcast Notice\n");
        printf("10. Search User\n");
        printf("11. Logout\n");

        printf("Enter Choice: ");
        choice = getNumber();

        switch (choice) {
            case 1:  adminApproval(); break;
            case 2:  viewResetHistory(); break;
            case 3:  viewAllUsers(); break;
            case 4:  blockUnblockUser(); break;
            case 5:  unlockAccount(); break;
            case 6:  systemStats(); break;
            case 7:  viewAllComplaints(); break;
            case 8:  deleteComplaint(); break;
            case 9:  broadcastNotice(); break;
            case 10: searchUser(); break;
            case 11: saveAll(); return;
            default: printf("Invalid Choice!\n");
        }
        saveAll();
    }
}
