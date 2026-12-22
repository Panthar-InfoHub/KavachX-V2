// One Google AI client for the whole watcher (vision + embeddings).
// Vertex AI by default (logs in as the VM's own service account); see settings.aiBackend.
import { GoogleGenAI } from "@google/genai";
import { settings } from "../settings.ts";

export const googleAi =
  settings.aiBackend === "gemini-api"
    ? new GoogleGenAI({ apiKey: settings.geminiApiKey })
    : new GoogleGenAI({ vertexai: true, project: settings.googleProject, location: settings.googleLocation });
