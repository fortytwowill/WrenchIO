import type { ModuleDef } from "../../app/modules";
import AssistantPage from "./AssistantPage";

const aiAssistant: ModuleDef = {
  routes: [{ path: "/ai-assistant", element: <AssistantPage /> }],
};

export default aiAssistant;
