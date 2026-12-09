# ResolveDesk — Static Website Demo

This package is a **static front-end demonstration** of ResolveDesk, a Complaint Management System concept.

## Pages
- `index.html` — landing page
- `about.html` — About page
- `features.html` — Features page
- `contact.html` — Contact page (demo confirmation only)
- `login.html` — demo sign-in screen
- `register.html` — demo registration screen
- `dashboard.html` — sample dashboard and complaint list
- `submit-complaint.html` — demo complaint submission form

## Run locally
Open `index.html` in a browser, or use VS Code Live Server. No PHP, MySQL, XAMPP, or build step is required.

## Publish with GitHub Pages
1. Create a public GitHub repository.
2. Upload the contents of this folder (make sure `index.html` is in the repository root).
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select branch `main` and folder `/ (root)`, then Save.
6. Wait for GitHub Pages to publish the site. The public URL will be shown in the Pages section.

## Important limitations
This is a front-end-only prototype. GitHub Pages serves static files and cannot run PHP or connect to MySQL. Login and registration are simulated; they do not provide real authentication or create server-side accounts. Demo complaint submissions are stored in the current browser's `localStorage` only and are not visible to other users or administrators. Dashboard figures and sample records are illustrative. Do not enter real personal or confidential information.

The original PHP/MySQL application is not included in this static deployment package. Keep a separate backup of the original backend project if you still need the full XAMPP version.
