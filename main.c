#include "common.h"
#include "common_impl.h"

/* Program entry point */
int main() {

    int choice;

    srand((unsigned int)time(NULL));   // random salt er jonno
    loadAll();                         // CSV theke ager data ane

    while (1) {

        printf(MAGENTA"\n--------*********--------\n"RESET);
        printf(YELLOW" COMPLAINT MANAGEMENT SYSTEM\n"RESET);
        printf(MAGENTA"\n--------*********--------\n"RESET);

        printf(BLUE"1. Registration\n"RESET);
        printf(BLUE"2. Login\n"RESET);
        printf(BLUE"3. Forgot Password\n"RESET);
        printf(BLUE"4. Admin Login\n"RESET);
        printf(BLUE"5. Exit\n"RESET);

        printf("Enter Choice: ");
        choice = getNumber();

        switch (choice) {

            case 1:
                registration();
                break;

            case 2:
                login();
                break;

            case 3:
                forgotPassword();
                break;

            case 4: {
                char adminEmail[100];
                char adminPass[50];

                printf(BLUE"Admin Gmail: "RESET);
                scanf("%99s", adminEmail);

                readPassword("Admin Password", adminPass);

                if (strcmp(adminEmail, "admin@gmail.com") == 0 &&
                    strcmp(adminPass, "admin123") == 0) {

                    adminDashboard();

                } else {
                    printf(RED"Invalid Admin Login!\n"RESET);
                }

                break;
            }

            case 5:
                saveAll();
                return 0;

            default:
                printf("Invalid Choice!\n");
        }
        saveAll();
    }

    return 0;
}
