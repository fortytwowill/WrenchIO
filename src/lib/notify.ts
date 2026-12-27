import { notifications } from "@mantine/notifications";
import { failureText } from "../api/client";

/** Shows why an action failed, for actions that do not sit inside a form. */
export const notifyError = (error: unknown) =>
  notifications.show({ color: "red", autoClose: false, message: failureText(error) });
