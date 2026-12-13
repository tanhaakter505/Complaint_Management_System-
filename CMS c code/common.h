#ifndef COMMON_H
#define COMMON_H

#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <time.h>

#ifdef _WIN32
#include <conio.h>
#else
#include <termios.h>
#include <unistd.h>
#endif

#define MAX 100              // maximum user
#define MAX_COMPLAINTS 500   // maximum complaint
#define MAX_NOTICES 500      // maximum notification
#define OVERDUE_SECONDS 60   // 60 sec er beshi purano complaint = overdue (demo er jonno)
#define RED     "\033[31m"
#define GREEN   "\033[32m"
#define YELLOW  "\033[33m"
#define BLUE    "\033[34m"
#define MAGENTA "\033[35m"
#define CYAN    "\033[36m"
#define RESET   "\033[0m"

struct User {
    char name[50];
    char email[100];
    char password[50];          // plain password na, encrypt kora "salt$hash" thake
    char role[30];              // "User" / "Support Staff" / "Department Manager"
    int status;                 // 0 Pending, 1 Approved, 2 Rejected, 3 Blocked
    char security_answer[50];   // eta-o encrypt kora thake
    int reset_count;            // koybar password reset korse
    int failed_attempts;        // vul password koybar dise
    time_t lock_until;          // account kokhon porjonto lock
};

struct Complaint {
    int id;
    char title[50];
    char description[100];
    int category;           // 0 Technical, 1 Billing, 2 Service, 3 Facility, 4 Other
    int priority;           // 1 Low, 2 Medium, 3 High
    int status;             // 0 Pending, 1 Assigned, 2 In Progress, 3 Resolved, 4 Closed, 5 Rejected
    char userEmail[100];    // je complaint korse
    char staffEmail[100];   // je staff kaj korbe (khali = ekhono deoa hoy nai)
    int anonymous;          // 1 hole staff user er nam dekhbe na
    int rating;             // 0 = rating deoa hoy nai, 1 theke 5
    char feedback[50];
    char remark[100];       // staff er reply / manager er reject reason
    time_t createdAt;       // complaint er somoy
    int meToo;              // koyjon "Me Too" disse
    int escalated;          // 1 hole manager er kache pathano hoyese
    int voters[MAX];        // voters[3] = 1 mane 3 number user vote dise
};

struct Notice {
    char email[100];        // kake pathano hoyese
    char msg[200];
    int seen;               // 0 = notun, 1 = pora hoye gese
};

extern struct User users[MAX];
extern struct Complaint complaints[MAX_COMPLAINTS];
extern struct Notice notices[MAX_NOTICES];

extern int totalUsers;
extern int totalComplaints;
extern int totalNotices;
extern int nextComplaintId;

extern const char *statusText[6];
extern const char *priorityText[4];
extern const char *categoryText[5];
extern const char *userStatusText[4];

/* Function prototypes */
unsigned long long makeHash(char text[], char salt[]);
void encryptPassword(char plain[], char out[]);
int checkPassword(char plain[], char saved[]);
int getKey();
void readPassword(char prompt[], char pass[]);
int getNumber();
int findUser(char email[]);
int findComplaint(int id);
int askComplaint();
int isMyComplaint(int i, int u);
int isAssignedToMe(int i, int s);
void removeComplaint(int index);
void addNotification(char email[], char msg[]);
void notifyRole(char role[], char msg[]);
void showNotifications(char email[]);
void printComplaint(int i, int hideName);
int staffWorkload(char staffEmail[]);
int staffResolved(char staffEmail[]);
float staffAvgRating(char staffEmail[]);
void changePassword(int u);
void writeText(FILE *f, char text[]);
int splitLine(char line[], char field[][256], int maxField);
void saveAll();
void loadAll();
int validGmail(char emailname[]);
void registration();
void forgotPassword();
void submitComplaint(int u);
void myComplaints(int u);
void trackComplaint(int u);
void editComplaint(int u);
void cancelComplaint(int u);
void rateComplaint(int u);
void reopenComplaint(int u);
void meTooVote(int u);
void sendReminder(int u);
void userStats(int u);
void userDashboard(int u);
void staffAssignedList(int s);
void startWork(int s);
void resolveComplaint(int s);
void addRemark(int s);
void urgentFirst(int s);
void escalateToManager(int s);
void staffPerformance(int s);
void staffSearch(int s);
void workHistory(int s);
void staffDashboard(int s);
void unassignedList();
int showStaffList();
void assignComplaint();
void autoAssign();
void escalatedList();
void changePriority();
void overdueList();
void closeComplaint();
void rejectComplaint();
void staffLeaderboard();
void categoryReport();
void satisfactionReport();
void noticeToStaff();
void managerDashboard(int m);
void adminApproval();
void viewResetHistory();
void viewAllUsers();
void blockUnblockUser();
void unlockAccount();
void systemStats();
void viewAllComplaints();
void deleteComplaint();
void broadcastNotice();
void searchUser();
void adminDashboard();
void login();
int main();

#endif
