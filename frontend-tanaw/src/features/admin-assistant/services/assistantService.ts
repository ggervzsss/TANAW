import { apiPaths, type ApiAssistantQuestion, type ApiAssistantReply, type ApiAssistantSuggestions } from "@/contracts/api";
import { apiClient } from "@/shared/lib/apiClient";

/** Ask TANAW Insights. It answers from TANAW's own records; nothing leaves TANAW. */
export async function askAssistant(question: ApiAssistantQuestion) {
  const response = await apiClient.post<ApiAssistantReply>(apiPaths.assistantQuestions, question);
  return response.data;
}

export async function fetchAssistantSuggestions() {
  const response = await apiClient.get<ApiAssistantSuggestions>(apiPaths.assistantSuggestions);
  return response.data;
}

export const assistantSuggestionsQueryKey = ["assistant", "suggestions"] as const;
