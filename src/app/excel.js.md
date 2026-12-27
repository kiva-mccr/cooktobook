# excel.js

Turns the tabs of the spreadsheet into an Excel file and back, for services that keep files.

## Rules and pitfalls

- The whole file is written each time. Tabs that people added go along with what is in their cells, but colours, widths and formulas do not.
- Text cells are marked as text, also empty ones. Otherwise Excel turns "1/2" into a date as someone types it.
