import { Router, type IRouter } from "express";
import Groq from "groq-sdk";
import { AiChatBody, AiSummarizeBody } from "@workspace/api-zod";
import { logger } from "../lib/logger";

const router: IRouter = Router();

if (!process.env.GROQ_API_KEY) {
  logger.warn("GROQ_API_KEY is not set — AI endpoints will fail");
}

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

router.post("/ai/chat", async (req, res): Promise<void> => {
  const parsed = AiChatBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { message, context, roomId } = parsed.data;

  try {
    const systemPrompt = `You are an intelligent AI meeting assistant integrated into a live video conference.
Your name is "MeetAI". You help participants by answering questions, providing insights, and assisting with meeting content.
${context ? `\nCurrent meeting transcript so far:\n${context}` : ""}
${roomId ? `\nRoom ID: ${roomId}` : ""}

Keep your responses concise, helpful, and professional. You can summarize, answer questions, provide definitions, and offer suggestions.`;

    const completion = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: message },
      ],
      max_tokens: 512,
      temperature: 0.7,
    });

    const reply = completion.choices[0]?.message?.content ?? "I'm sorry, I couldn't generate a response.";
    req.log.info({ roomId }, "AI chat response generated");
    res.json({ reply });
  } catch (err) {
    req.log.error({ err }, "AI chat error");
    res.status(500).json({ error: "AI service error" });
  }
});

router.post("/ai/summarize", async (req, res): Promise<void> => {
  const parsed = AiSummarizeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { transcript, mode, title } = parsed.data;

  if (!transcript || transcript.trim().length < 10) {
    res.status(400).json({ error: "Transcript is too short to summarize" });
    return;
  }

  try {
    let prompt: string;

    if (mode === "book") {
      prompt = `You are an expert meeting summarizer. Convert the following meeting transcript into a comprehensive, well-structured summary formatted like chapters in a professional book.

Meeting Title: ${title ?? "Untitled Meeting"}

Structure your response with these sections:
# Introduction
Brief overview of the meeting's purpose and participants' goals.

# Core Discussions
Detailed coverage of the main topics discussed, organized by theme.

# Key Decisions & Outcomes
All decisions made and conclusions reached.

# Action Items
Specific tasks, owners, and deadlines mentioned.

# Conclusions
Final thoughts and next steps.

Transcript:
${transcript}`;
    } else {
      prompt = `You are an expert meeting summarizer. Create a concise, professional summary of the following meeting transcript.

Meeting Title: ${title ?? "Untitled Meeting"}

Include: key topics discussed, decisions made, action items, and any important conclusions. Write in clear paragraphs.

Transcript:
${transcript}`;
    }

    const completion = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [
        { role: "user", content: prompt },
      ],
      max_tokens: 2048,
      temperature: 0.3,
    });

    const summary = completion.choices[0]?.message?.content ?? "Could not generate summary.";
    req.log.info({ mode }, "Meeting summarized");
    res.json({ summary, mode, title: title ?? null });
  } catch (err) {
    req.log.error({ err }, "AI summarize error");
    res.status(500).json({ error: "AI service error" });
  }
});

export default router;
