# ListHaven

A self-hosted, local-first app for task lists and list types built on them (such as shopping lists), shared between users.

## Lists and tasks

**Task**:
A single entry in a list. Every list type is built on tasks; a list type only changes how a task is labelled and which extra fields it has (a shopping list may show a task as "item").
_Avoid_: Item, Todo, Entry, Article

**List**:
A named, ordered collection of tasks with exactly one list type.
_Avoid_: Project

**Subtask**:
A task placed under another task. For now a subtask cannot have subtasks of its own.
_Avoid_: Subitem, Child task

**List type**:
The kind of a list (for example `todo` or `shopping`) that decides its labels, extra fields and views. It is described as data, not code, and can change at any time without losing data.
_Avoid_: Category, Template

**Board**:
A list type that shows its tasks in columns, at first to do, in progress and done. A board is one list, not several.
_Avoid_: Kanban, Project

**Collection**:
A list type that shows its tasks as tiles with their photo.
_Avoid_: Gallery, Album

**Column**:
The place of a task on a board. Every task on a board is in exactly one column; a done task is in the last one. The members name the columns and choose how many there are.
_Avoid_: Status, Stage, Lane

**Module**:
Built-in code that provides one behaviour a list type can switch on, such as suggestions.
_Avoid_: Plugin, Extension

**Done**:
The state of a task that has been checked off. A done task stays in its list until it is deleted.
_Avoid_: Completed, Checked, Closed

**Done by**:
The member who marked a task as done.
_Avoid_: Completed by, Checked by

**Starred**:
A mark one user puts on a task for themselves; other members do not see it.
_Avoid_: Favourite, Important (a pinned list is something else)

**Photo**:
The one picture a task can have. Every device has its small preview; the large photo is loaded when somebody opens it.
_Avoid_: Image, Attachment

**Tag**:
A coloured label that belongs to one list. A task can have several tags of its list; every member sees them.
_Avoid_: Label, Category (the group of a shopping item), Status (a column on a board)

**Due date**:
The date a task is due, with an optional time of day. It is the same for every member, and it is when the task rings (at 9:00 without a time).
_Avoid_: Deadline, Reminder

**Category**:
The group of an item on a shopping list, such as Pantry. The members choose the categories of a list and their order.

**Suggestion**:
A task name offered while adding to a shopping list, taken from that list's own history.
_Avoid_: Autocomplete, Recommendation

**List group**:
A named section in one user's sidebar that holds some of their lists. Each user groups lists for themselves; a list is in at most one of a user's list groups.
_Avoid_: Folder, Group, Space

**Pinned list**:
A list one user has marked for quick access; on mobile it appears in the strip at the top. Pinning grants nothing and other members do not see it.
_Avoid_: Favourite list, Starred list

## Sharing

**Profile picture**:
The circle that stands for a person: a colour with one or two letters, or a small picture. It belongs to the account, so it looks the same in every list.

**Member**:
A user who has access to a list, with exactly one role in it.
_Avoid_: Collaborator, Participant

**Role**:
What a member may do in a list: `owner`, `editor` or `viewer`.
_Avoid_: Permission, Access level

**Admin**:
An account that may manage other accounts on the server. The main admin is the first account; only it makes other accounts admins and gets at the server's backups.
_Avoid_: Owner (that is a role in a list), Superuser

## Extending

**Add-on**:
A server-side extension that connects ListHaven to another system or adds server behaviour, such as a Google Tasks sync.
_Avoid_: Plugin, Mod, Integration
