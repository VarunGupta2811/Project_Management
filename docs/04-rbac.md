# Role-Based Authorization

Roles exist at two levels:

- Workspace roles determine workspace and project administration scope.
- Project roles determine task, comment, member, and approval access.

Authorization is checked on protected API routes. The project owner or workspace owner receives administrative access; other users require an explicit workspace or project membership where appropriate.
