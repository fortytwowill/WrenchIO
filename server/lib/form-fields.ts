/** The work order and request form fields a company can make required, optional or hidden, in display order. Data only: the web app imports it. */
export const WORK_ORDER_FORM_FIELDS = [
  "description",
  "priority",
  "images",
  "asset",
  "primaryUser",
  "assignedTo",
  "team",
  "location",
  "dueDate",
  "category",
  "files",
  "signature",
  "completeFiles",
  "completeTasks",
  "completeTime",
  "completeParts",
  "completeCost",
] as const;

export const REQUEST_FORM_FIELDS = ["asset", "location", "primaryUser", "dueDate", "category", "team"] as const;
